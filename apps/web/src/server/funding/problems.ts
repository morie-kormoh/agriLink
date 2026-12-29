import "server-only";
import { PledgeProblemStatus, Prisma, type Tx, prisma } from "@agrilink/db";
import {
  correctionDecisionSchema,
  correctionSchema,
  pledgeProblemSchema,
  problemAnswerSchema,
  problemSolvedSchema,
  type CorrectionDecisionInput,
  type CorrectionInput,
  type PledgeProblemInput,
  type ProblemAnswerInput,
  type ProblemSolvedInput,
} from "@agrilink/validation";
import { type Actor, can } from "@agrilink/validation/permissions";
import { audit } from "../audit";
import { AppError, forbidden, notFound } from "../errors";
import { notifyBell } from "../notify/service";
import { campaignScope } from "./campaigns";
import { farmersPaidFor, holdCampaign, leftFor, tooMuch } from "./paybacks";
import { ownPledge, seesBackers } from "./pledges";

/**
 * When backer and partner disagree. The backer reports a problem, the partner answers with proof, a
 * SaloneFarm admin closes it. A wrong payback is corrected only when an admin agrees, and what was
 * written first is kept.
 */
const onlyAdmin = (actor: Actor) => {
  if (actor.role !== "SUPER_ADMIN") throw forbidden();
};
const members = async (where: Prisma.MembershipWhereInput) =>
  (
    await prisma.membership.findMany({
      where: { ...where, active: true, user: { status: "ACTIVE" } },
      select: { userId: true },
    })
  ).map((m) => m.userId);
const admins = () => members({ role: "SUPER_ADMIN" });
const staffOf = (orgId: string) => members({ orgId, role: "FUNDING_PARTNER" });

// --- Problems ------------------------------------------------------------------
export async function reportProblem(input: PledgeProblemInput, ip: string) {
  const data = pledgeProblemSchema.parse(input);
  const p = await ownPledge({ code: data.code, contact: data.contact }, ip);
  await prisma.$transaction(async (tx) => {
    // The pledge is the lock: a double click must not report twice.
    await tx.$queryRaw`SELECT id FROM "Pledge" WHERE id = ${p.id} FOR UPDATE`;
    const [open, today] = await Promise.all([
      tx.pledgeProblem.count({ where: { pledgeId: p.id, status: { not: "SOLVED" } } }),
      tx.pledgeProblem.count({
        where: { pledgeId: p.id, createdAt: { gt: new Date(Date.now() - 86_400_000) } },
      }),
    ]);
    if (open)
      throw new AppError("CONFLICT", "We are already looking at a problem with this pledge.");
    if (today >= 3) throw new AppError("RATE_LIMITED", "Too many reports today. Try tomorrow.");
    const x = await tx.pledgeProblem.create({
      data: { pledgeId: p.id, reason: data.reason, message: data.message },
    });
    await audit(tx, {
      actor: null,
      action: "pledge.problem_reported",
      entity: "PledgeProblem",
      entityId: x.id,
      after: { ref: p.ref, reason: x.reason },
    });
  });
  const vars = { ref: p.ref };
  await notifyBell(await admins(), "pledge.problem", vars, "/admin/problems");
  await notifyBell(
    await staffOf(p.campaign.partnerOrgId),
    "pledge.problem",
    vars,
    "/partner/problems",
  );
}

/** The partner's side, with the reference of the payment as proof. Can be changed until closed. */
export async function answerProblem(actor: Actor, id: string, input: ProblemAnswerInput) {
  if (!can(actor, "campaign.service") || !actor.orgId) throw forbidden();
  const data = problemAnswerSchema.parse(input);
  const x = await prisma.pledgeProblem.findFirst({
    where: { id, pledge: { campaign: { partnerOrgId: actor.orgId } } },
    select: {
      pledge: { select: { ref: true, campaign: { select: { partnerOrg: true } } } },
    },
  });
  if (!x) throw notFound("Problem");
  await prisma.$transaction(async (tx) => {
    const n = await tx.pledgeProblem.updateMany({
      where: { id, status: { not: "SOLVED" } },
      data: {
        status: "ANSWERED",
        answer: data.answer,
        answerReference: data.reference,
        answeredById: actor.userId,
        answeredAt: new Date(),
      },
    });
    if (n.count !== 1) throw new AppError("CONFLICT", "This problem is already solved.");
    await audit(tx, {
      actor,
      action: "pledge.problem_answered",
      entity: "PledgeProblem",
      entityId: id,
      after: { answer: data.answer, reference: data.reference },
    });
  });
  await notifyBell(
    await admins(),
    "pledge.problemAnswered",
    { ref: x.pledge.ref, partner: x.pledge.campaign.partnerOrg.name },
    "/admin/problems",
  );
}

/** SaloneFarm closes it and tells the backer what came out. */
export async function solveProblem(actor: Actor, id: string, input: ProblemSolvedInput) {
  onlyAdmin(actor);
  const { resolution } = problemSolvedSchema.parse(input);
  await prisma.$transaction(async (tx) => {
    const n = await tx.pledgeProblem.updateMany({
      where: { id, status: { not: "SOLVED" } },
      data: { status: "SOLVED", resolution, solvedById: actor.userId, solvedAt: new Date() },
    });
    if (n.count !== 1) throw new AppError("CONFLICT", "This problem is already solved.");
    await audit(tx, {
      actor,
      action: "pledge.problem_solved",
      entity: "PledgeProblem",
      entityId: id,
      after: { resolution },
    });
  });
}

const visible = (actor: Actor): Prisma.PledgeWhereInput => {
  if (!seesBackers(actor)) throw forbidden();
  return { campaign: campaignScope(actor) };
};
const pledgeFacts = {
  select: {
    ref: true,
    backerName: true,
    backerContact: true,
    amountLe: true,
    repaidLe: true,
    status: true,
    partnerRef: true,
    campaign: { select: { id: true, title: true, partnerOrg: { select: { name: true } } } },
  },
} satisfies Prisma.PledgeDefaultArgs;

export async function listProblems(
  actor: Actor,
  f: { status?: string; page?: number },
  pageSize = 20,
) {
  const pledge = visible(actor);
  const status = Object.values(PledgeProblemStatus).find((s) => s === f.status);
  // Without a choice: everything that still needs somebody.
  const where: Prisma.PledgeProblemWhereInput = {
    pledge,
    status: f.status === "ALL" ? undefined : (status ?? { not: "SOLVED" }),
  };
  const [total, open, answered, corrections] = await Promise.all([
    prisma.pledgeProblem.count({ where }),
    prisma.pledgeProblem.count({ where: { pledge, status: "OPEN" } }),
    prisma.pledgeProblem.count({ where: { pledge, status: "ANSWERED" } }),
    prisma.paybackCorrection.findMany({
      where: { status: "WAITING", payback: { pledge } },
      orderBy: { createdAt: "asc" },
      take: 50,
      include: { payback: { include: { pledge: pledgeFacts } } },
    }),
  ]);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, Math.floor(f.page || 1)), pages);
  const items = await prisma.pledgeProblem.findMany({
    where,
    orderBy: [{ createdAt: status === "SOLVED" ? "desc" : "asc" }, { id: "asc" }],
    skip: (page - 1) * pageSize,
    take: pageSize,
    include: { pledge: pledgeFacts },
  });
  return { items, corrections, open, answered, total, page, pages };
}

/** One pledge for the partner that holds it and for SaloneFarm. */
export async function pledgeDetail(actor: Actor, ref: string) {
  const p = await prisma.pledge.findFirst({
    where: { ref, ...visible(actor) },
    include: {
      campaign: { include: { partnerOrg: { select: { name: true } } } },
      paybacks: {
        orderBy: { createdAt: "desc" },
        include: { corrections: { orderBy: { createdAt: "asc" } } },
      },
      problems: { orderBy: { createdAt: "desc" }, include: { pledge: pledgeFacts } },
    },
  });
  if (!p) throw notFound("Pledge");
  return p;
}

// --- Corrections ---------------------------------------------------------------
/** The payback with its campaign locked: nothing else can change the money meanwhile. */
async function heldPayback(tx: Tx, id: string, partnerOrgId?: string) {
  const find = () =>
    tx.pledgePayback.findFirst({
      where: { id, ...(partnerOrgId ? { pledge: { campaign: { partnerOrgId } } } : {}) },
      include: { pledge: { include: { campaign: { include: { partnerOrg: true } } } } },
    });
  const seen = await find();
  if (!seen) throw notFound("Payback");
  await holdCampaign(tx, seen.pledge.campaignId);
  return (await find())!;
}
type Held = Awaited<ReturnType<typeof heldPayback>>;

/** More money has the same limits as a new payback. Less is always possible. */
async function allowed(tx: Tx, b: Held, toLe: Prisma.Decimal) {
  const more = toLe.minus(b.amountLe);
  if (more.lte(0)) return more;
  const left = leftFor(b.pledge, b.pledge.campaign.expectedReturnPct);
  if (left.lt(more)) throw tooMuch(left.toFixed(2));
  await farmersPaidFor(tx, b.pledge.campaignId, more.toFixed(2));
  return more;
}

export async function askCorrection(actor: Actor, paybackId: string, input: CorrectionInput) {
  if (!can(actor, "campaign.service") || !actor.orgId) throw forbidden();
  const orgId = actor.orgId;
  const data = correctionSchema.parse(input);
  const b = await prisma.$transaction(async (tx) => {
    const b = await heldPayback(tx, paybackId, orgId);
    if (b.amountLe.equals(data.amountLe))
      throw new AppError("VALIDATION", "This is the amount that is already recorded.");
    if (await tx.paybackCorrection.count({ where: { paybackId, status: "WAITING" } }))
      throw new AppError("CONFLICT", "A correction of this payback is already waiting.");
    await allowed(tx, b, new Prisma.Decimal(data.amountLe));
    const c = await tx.paybackCorrection.create({
      data: {
        paybackId,
        fromLe: b.amountLe,
        toLe: data.amountLe,
        reason: data.reason,
        requestedById: actor.userId,
      },
    });
    await audit(tx, {
      actor,
      action: "payback.correction_asked",
      entity: "PaybackCorrection",
      entityId: c.id,
      before: { amountLe: b.amountLe },
      after: { ref: b.pledge.ref, amountLe: data.amountLe, reason: data.reason },
    });
    return b;
  });
  await notifyBell(
    await admins(),
    "payback.correction",
    { ref: b.pledge.ref, partner: b.pledge.campaign.partnerOrg.name },
    "/admin/problems",
  );
}

export async function decideCorrection(actor: Actor, id: string, input: CorrectionDecisionInput) {
  onlyAdmin(actor);
  const data = correctionDecisionSchema.parse(input);
  const found = await prisma.paybackCorrection.findUnique({ where: { id } });
  if (!found) throw notFound("Correction");
  const b = await prisma.$transaction(async (tx) => {
    const b = await heldPayback(tx, found.paybackId);
    const n = await tx.paybackCorrection.updateMany({
      where: { id, status: "WAITING" },
      data: {
        status: data.approve ? "APPROVED" : "DECLINED",
        decidedById: actor.userId,
        decidedAt: new Date(),
        decisionNote: data.note,
      },
    });
    if (n.count !== 1) throw new AppError("CONFLICT", "This correction is already decided.");
    if (data.approve) {
      const change = await allowed(tx, b, found.toLe);
      const repaidLe = b.pledge.repaidLe.plus(change);
      await tx.pledgePayback.update({ where: { id: b.id }, data: { amountLe: found.toLe } });
      await tx.pledge.update({
        where: { id: b.pledgeId },
        data: { repaidLe, status: repaidLe.gte(b.pledge.amountLe) ? "REPAID" : "CONFIRMED" },
      });
    }
    await audit(tx, {
      actor,
      action: data.approve ? "payback.corrected" : "payback.correction_declined",
      entity: "PaybackCorrection",
      entityId: id,
      before: { amountLe: found.fromLe },
      after: { ref: b.pledge.ref, amountLe: found.toLe, note: data.note },
    });
    return b;
  });
  await notifyBell(
    await staffOf(b.pledge.campaign.partnerOrgId),
    "payback.correctionDecided",
    { ref: b.pledge.ref, approved: data.approve ? "yes" : "no" },
    `/partner/pledges/${b.pledge.ref}`,
  );
}
