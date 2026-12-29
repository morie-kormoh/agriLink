import "server-only";
import { type CampaignStatus, Prisma, type Tx, nextSequenceValue, prisma } from "@agrilink/db";
import {
  campaignSchema,
  formatLe,
  reviewCampaignSchema,
  type CampaignInput,
} from "@agrilink/validation";
import { type Actor, can } from "@agrilink/validation/permissions";
import type { z } from "zod";
import { audit } from "../audit";
import { AppError, forbidden, notFound } from "../errors";
import { licensed } from "../partners/service";
import { campaignOwed } from "./paybacks";

/**
 * Crowdfunded input pools (module 12). The licensed partner takes, holds and repays backers' money;
 * the lender lends it. SaloneFarm shows the campaign and mirrors what the partner reports.
 */
export const PUBLIC_STATUSES = ["LIVE", "FUNDED", "DEPLOYED", "REPAYING", "CLOSED"] as const;
/** Fewer farmers than this could be recognised: show no numbers about them. */
export const MIN_GROUP = 5;
const zero = () => new Prisma.Decimal(0);

const include = {
  cooperative: { select: { id: true, name: true, district: { select: { name: true } } } },
  partnerOrg: { select: { id: true, name: true } },
  loanProduct: {
    select: { id: true, name: true, lenderOrgId: true, lenderOrg: { select: { name: true } } },
  },
} satisfies Prisma.CampaignInclude;

export function campaignScope(actor: Actor): Prisma.CampaignWhereInput {
  if (!can(actor, "campaign.read")) throw forbidden();
  const orgId = actor.orgId ?? "-";
  switch (actor.role) {
    case "SUPER_ADMIN":
      return {};
    case "COOP_ADMIN":
    case "COOP_STAFF":
      return { cooperativeId: orgId };
    // Partner and lender see a campaign from the moment it is sent to them.
    case "FUNDING_PARTNER":
      return { partnerOrgId: orgId, status: { not: "DRAFT" } };
    case "LENDER_ADMIN":
    case "LENDER_OFFICER":
      return { loanProduct: { lenderOrgId: orgId }, status: { not: "DRAFT" } };
    default:
      throw forbidden();
  }
}

export async function listCampaigns(actor: Actor) {
  return prisma.campaign.findMany({
    where: campaignScope(actor),
    orderBy: { createdAt: "desc" },
    include: { ...include, _count: { select: { pledges: true, loans: true } } },
  });
}

export async function getCampaign(actor: Actor, id: string) {
  const c = await prisma.campaign.findFirst({
    where: { AND: [{ id }, campaignScope(actor)] },
    include,
  });
  if (!c) throw notFound("Campaign");
  return c;
}

/** What a co-op can choose from when it builds a campaign. */
export async function campaignChoices(actor: Actor) {
  if (!can(actor, "campaign.create")) throw forbidden();
  const [partners, products] = await Promise.all([
    prisma.organization.findMany({
      where: { type: "CROWDFUND_PARTNER", ...licensed },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.loanProduct.findMany({
      where: { active: true },
      select: { id: true, name: true, lenderOrg: { select: { name: true } } },
      orderBy: { name: "asc" },
    }),
  ]);
  return { partners, products };
}

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

export async function saveCampaign(actor: Actor, input: CampaignInput, id?: string) {
  if (!can(actor, "campaign.create") || !actor.orgId) throw forbidden();
  const cooperativeId = actor.orgId;
  const data = campaignSchema.parse(input);
  if (data.closesAt <= new Date())
    throw new AppError("VALIDATION", "The closing day must be in the future.");
  const [partner, product] = await Promise.all([
    prisma.organization.findFirst({
      where: { id: data.partnerOrgId, type: "CROWDFUND_PARTNER", ...licensed },
    }),
    prisma.loanProduct.findFirst({ where: { id: data.loanProductId, active: true } }),
  ]);
  if (!partner)
    throw new AppError("VALIDATION", "Choose a crowdfunding partner with a checked licence.");
  if (!product) throw notFound("Loan product");
  return prisma.$transaction(async (tx) => {
    if (id) {
      const n = await tx.campaign.updateMany({
        where: { id, cooperativeId, status: "DRAFT" },
        data,
      });
      if (n.count !== 1)
        throw new AppError(
          "CONFLICT",
          "Only a draft can be changed. Ask the partner to return it.",
        );
    }
    const n = id ? 0 : await nextSequenceValue(tx, "campaign");
    const c = id
      ? await tx.campaign.findUniqueOrThrow({ where: { id } })
      : await tx.campaign.create({
          data: {
            ...data,
            ref: `CMP-${String(n).padStart(6, "0")}`,
            slug: `${slugify(data.title) || "campaign"}-${n}`,
            cooperativeId,
            createdById: actor.userId,
          },
        });
    await audit(tx, {
      actor,
      action: id ? "campaign.updated" : "campaign.created",
      entity: "Campaign",
      entityId: c.id,
      after: { ref: c.ref, title: c.title, targetLe: c.targetLe },
    });
    return c;
  });
}

export async function submitCampaign(actor: Actor, id: string) {
  if (!can(actor, "campaign.create")) throw forbidden();
  const c = await getCampaign(actor, id);
  if (c.closesAt <= new Date())
    throw new AppError("CONFLICT", "The closing day has passed. Change it first.");
  await prisma.$transaction(async (tx) => {
    const n = await tx.campaign.updateMany({
      where: { id: c.id, status: "DRAFT" },
      data: {
        status: "SUBMITTED",
        partnerApprovedAt: null,
        lenderApprovedAt: null,
        reviewNote: null,
      },
    });
    if (n.count !== 1) throw new AppError("CONFLICT", "This campaign was already sent.");
    await audit(tx, { actor, action: "campaign.submitted", entity: "Campaign", entityId: c.id });
  });
}

/** The partner and the lender each decide. It goes live when both agree. */
export async function reviewCampaign(
  actor: Actor,
  id: string,
  input: z.input<typeof reviewCampaignSchema>,
) {
  if (!can(actor, "campaign.review")) throw forbidden();
  const { decision, note } = reviewCampaignSchema.parse(input);
  await getCampaign(actor, id);
  const partner = actor.role === "FUNDING_PARTNER";
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Campaign" WHERE id = ${id} FOR UPDATE`;
    const c = await tx.campaign.findUniqueOrThrow({ where: { id } });
    if (c.status !== "SUBMITTED")
      throw new AppError("CONFLICT", "This campaign is not waiting for a decision.");
    if (decision === "RETURN") {
      await tx.campaign.update({
        where: { id },
        data: {
          status: "DRAFT",
          reviewNote: note,
          partnerApprovedAt: null,
          lenderApprovedAt: null,
        },
      });
    } else {
      if (!(await tx.organization.findFirst({ where: { id: c.partnerOrgId, ...licensed } })))
        throw new AppError("CONFLICT", "The partner's licence is not checked.");
      const partnerApprovedAt = partner ? new Date() : c.partnerApprovedAt;
      const lenderApprovedAt = partner ? c.lenderApprovedAt : new Date();
      await tx.campaign.update({
        where: { id },
        data: {
          partnerApprovedAt,
          lenderApprovedAt,
          ...(partnerApprovedAt && lenderApprovedAt ? { status: "LIVE" } : {}),
        },
      });
    }
    await audit(tx, {
      actor,
      action: decision === "APPROVE" ? "campaign.approved" : "campaign.returned",
      entity: "Campaign",
      entityId: id,
      after: { by: partner ? "partner" : "lender", note },
    });
  });
}

/** The partner sent the pool to the lender. From now on matching loans count against it. */
export async function markDeployed(actor: Actor, id: string, reference: string) {
  if (!can(actor, "campaign.service")) throw forbidden();
  const c = await getCampaign(actor, id);
  const ref = reference.trim();
  if (ref.length < 3 || ref.length > 80)
    throw new AppError("VALIDATION", "Enter the transfer reference.");
  await prisma.$transaction(async (tx) => {
    const n = await tx.campaign.updateMany({
      where: { id: c.id, status: "FUNDED" },
      data: { status: "DEPLOYED", deployedAt: new Date(), deployReference: ref },
    });
    if (n.count !== 1)
      throw new AppError("CONFLICT", "Only a fully funded campaign can be paid to the lender.");
    await audit(tx, {
      actor,
      action: "campaign.deployed",
      entity: "Campaign",
      entityId: c.id,
      after: { reference: ref, raisedLe: c.raisedLe },
    });
  });
}

/**
 * The partner stops paying back. Harvests can fail, so it may close while people miss money, but
 * only by naming the amount that is missing now.
 */
export async function finishCampaign(actor: Actor, id: string, unpaidLe = "0.00") {
  if (!can(actor, "campaign.service")) throw forbidden();
  const c = await getCampaign(actor, id);
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Campaign" WHERE id = ${c.id} FOR UPDATE`;
    const { owedLe, backers } = await campaignOwed(c.id, tx);
    if (owedLe !== unpaidLe)
      throw new AppError("CONFLICT", `Backers still miss ${formatLe(owedLe)}. Look at it again.`);
    const n = await tx.campaign.updateMany({
      where: { id: c.id, status: { in: ["DEPLOYED", "REPAYING"] } },
      data: { status: "CLOSED" },
    });
    if (n.count !== 1) throw new AppError("CONFLICT", "This campaign can't be closed now.");
    await audit(tx, {
      actor,
      action: "campaign.closed",
      entity: "Campaign",
      entityId: c.id,
      after: { unpaidLe: owedLe, unpaidBackers: backers },
    });
  });
}

/** Which pool pays for a loan that is being approved (or none). The pool is never exceeded. */
export async function campaignForLoan(
  tx: Tx,
  loan: { loanProductId: string; cooperativeId: string | null; amountLe: string },
): Promise<string | null> {
  if (!loan.cooperativeId) return null;
  const pools = await tx.campaign.findMany({
    where: {
      loanProductId: loan.loanProductId,
      cooperativeId: loan.cooperativeId,
      status: { in: ["DEPLOYED", "REPAYING"] },
    },
    orderBy: { deployedAt: "asc" },
    select: { id: true, raisedLe: true },
  });
  for (const p of pools) {
    await tx.$queryRaw`SELECT id FROM "Campaign" WHERE id = ${p.id} FOR UPDATE`;
    const used = await tx.loan.aggregate({
      where: { campaignId: p.id, status: { notIn: ["CANCELLED", "DECLINED"] } },
      _sum: { approvedLe: true },
    });
    if ((used._sum.approvedLe ?? zero()).plus(loan.amountLe).lte(p.raisedLe)) return p.id;
  }
  return null;
}

/** Totals over a pool's loans. No names, no single farmer: safe to show to backers. */
export async function campaignImpact(campaignId: string) {
  const loans = await prisma.loan.findMany({
    where: { campaignId, status: { notIn: ["CANCELLED", "DECLINED"] } },
    select: { farmerId: true, approvedLe: true, totalDueLe: true, repaidLe: true },
  });
  const sum = (f: (l: (typeof loans)[number]) => Prisma.Decimal | null) =>
    loans.reduce((s, l) => s.plus(f(l) ?? 0), zero());
  const due = sum((l) => l.totalDueLe);
  const repaid = sum((l) => l.repaidLe);
  return {
    farmers: new Set(loans.map((l) => l.farmerId)).size,
    loans: loans.length,
    lentLe: sum((l) => l.approvedLe).toFixed(2),
    dueLe: due.toFixed(2),
    repaidLe: repaid.toFixed(2),
    repaidPct: due.gt(0) ? Math.min(100, Math.floor(repaid.div(due).mul(100).toNumber())) : 0,
  };
}

/** Public list and page: no draft, no personal data. */
export async function publicCampaigns() {
  return prisma.campaign.findMany({
    where: { status: { in: [...PUBLIC_STATUSES] } },
    orderBy: [{ status: "asc" }, { closesAt: "asc" }],
    include,
    take: 60,
  });
}

export async function publicCampaign(slug: string) {
  const c = await prisma.campaign.findFirst({
    where: { slug, status: { in: [...PUBLIC_STATUSES, "UNFUNDED"] } },
    include,
  });
  if (!c) return null;
  const [backers, impact, partnerOk] = await Promise.all([
    prisma.pledge.count({
      where: { campaignId: c.id, status: { in: ["CONFIRMED", "REPAID"] } },
    }),
    campaignImpact(c.id),
    prisma.organization.count({ where: { id: c.partnerOrgId, ...licensed } }),
  ]);
  const now = new Date();
  return {
    ...c,
    backers,
    impact: impact.farmers >= MIN_GROUP ? impact : null,
    fewFarmers: impact.farmers > 0 && impact.farmers < MIN_GROUP,
    leftLe: Prisma.Decimal.max(c.targetLe.minus(c.raisedLe), 0).toFixed(2),
    open: c.status === "LIVE" && c.opensAt <= now && c.closesAt > now && partnerOk === 1,
  };
}

/** Daily: close campaigns whose time is up, and note when the first repayment arrives. */
export async function runCampaignJob(now = new Date()) {
  const ended = await prisma.campaign.findMany({
    where: { status: "LIVE", closesAt: { lte: now } },
    select: { id: true },
  });
  const move = (
    id: string,
    from: CampaignStatus,
    pick: (c: { raisedLe: Prisma.Decimal; targetLe: Prisma.Decimal }) => CampaignStatus,
  ) =>
    prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Campaign" WHERE id = ${id} FOR UPDATE`;
      const c = await tx.campaign.findUniqueOrThrow({ where: { id } });
      if (c.status !== from) return;
      const status = pick(c);
      await tx.campaign.update({ where: { id }, data: { status } });
      await audit(tx, {
        actor: null,
        action: `campaign.${status.toLowerCase()}`,
        entity: "Campaign",
        entityId: id,
        after: { raisedLe: c.raisedLe, targetLe: c.targetLe },
      });
    });
  for (const { id } of ended)
    await move(id, "LIVE", (c) => (c.raisedLe.gte(c.targetLe) ? "FUNDED" : "UNFUNDED"));
  const repaying = await prisma.campaign.findMany({
    where: { status: "DEPLOYED", loans: { some: { repaidLe: { gt: 0 } } } },
    select: { id: true },
  });
  for (const { id } of repaying) await move(id, "DEPLOYED", () => "REPAYING");
  return { closed: ended.length, repaying: repaying.length };
}
