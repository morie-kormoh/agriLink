import "server-only";
import { randomBytes } from "node:crypto";
import { PledgeStatus, Prisma, prisma } from "@agrilink/db";
import {
  checkPledgeSchema,
  type CheckPledgeInput,
  contactKey,
  formatLe,
  pledgeEventSchema,
  pledgeSchema,
  type PledgeEvent,
  type PledgeInput,
} from "@agrilink/validation";
import { type Actor, can } from "@agrilink/validation/permissions";
import { audit } from "../audit";
import { isDemoMode } from "../demo/flags";
import { AppError, forbidden, notFound } from "../errors";
import { oncePerEvent } from "../partners/service";
import { hitRateLimit } from "../rate-limit";
import { campaignImpact, campaignScope, MIN_GROUP, publicCampaign } from "./campaigns";
import { farmersPaidFor } from "./paybacks";

/** Backers (module 12). SaloneFarm notes the pledge and sends the person to the partner to pay. */

const newRef = () => `PLG-${randomBytes(5).toString("hex").toUpperCase()}`;

export async function createPledge(slug: string, input: PledgeInput, ip: string) {
  const data = pledgeSchema.parse(input);
  const rl = await hitRateLimit(`pledge:${ip}`, 10, 3600);
  if (!rl.allowed) throw new AppError("RATE_LIMITED", "Too many attempts. Try again in an hour.");
  const c = await publicCampaign(slug);
  if (!c) throw notFound("Campaign");
  if (!c.open) throw new AppError("CONFLICT", "This campaign is not taking pledges now.");
  if (new Prisma.Decimal(data.amountLe).gt(c.leftLe))
    throw new AppError("VALIDATION", `Only ${formatLe(c.leftLe)} is still needed.`);
  const partner = await prisma.partnerProfile.findUnique({ where: { orgId: c.partnerOrgId } });
  if (!partner?.checkoutUrl && !isDemoMode())
    throw new AppError("CONFLICT", "The partner can't take payments yet. Please try again later.");
  const pledge = await prisma.pledge.create({
    data: {
      ref: newRef(),
      campaignId: c.id,
      backerName: data.name,
      backerContact: data.contact,
      amountLe: data.amountLe,
      riskAcceptedAt: new Date(),
    },
  });
  const made = { ref: pledge.ref, amountLe: pledge.amountLe.toFixed(2) };
  if (!partner?.checkoutUrl) return { ...made, url: `/fund/checkout/${pledge.ref}` };
  // Only the reference and amount go in the address: never the person's name or contact.
  const url = new URL(partner.checkoutUrl);
  url.searchParams.set("ref", pledge.ref);
  url.searchParams.set("amount", pledge.amountLe.toFixed(2));
  url.searchParams.set("currency", "SLE");
  return { ...made, url: url.toString() };
}

/** A message from the partner about one pledge. Repeats are ignored. */
export async function handlePledgeEvent(partnerOrgId: string, body: unknown) {
  const e = pledgeEventSchema.parse(body);
  return oncePerEvent(partnerOrgId, e, { ...e }, () => applyPledgeEvent(partnerOrgId, e));
}

async function applyPledgeEvent(partnerOrgId: string, e: PledgeEvent) {
  const found = await prisma.pledge.findFirst({
    where: { ref: e.pledgeRef, campaign: { partnerOrgId } },
    select: { id: true, campaignId: true },
  });
  if (!found) throw notFound("Pledge");
  return prisma.$transaction(async (tx) => {
    // The campaign row is the lock: pledges confirmed together must all be counted.
    await tx.$queryRaw`SELECT id FROM "Campaign" WHERE id = ${found.campaignId} FOR UPDATE`;
    const campaign = await tx.campaign.findUniqueOrThrow({ where: { id: found.campaignId } });
    const p = await tx.pledge.findUniqueOrThrow({ where: { id: found.id } });
    const conflict = () =>
      new AppError("CONFLICT", `${e.type} does not fit a pledge that is ${p.status}.`);
    const sameAmount = () => {
      if (!p.amountLe.equals(e.amountLe))
        throw new AppError("VALIDATION", `The pledge is ${p.amountLe.toFixed(2)}.`);
    };
    let data: Prisma.PledgeUpdateInput;
    switch (e.type) {
      case "pledge.confirmed":
        if (p.status !== "PLEDGED") throw conflict();
        sameAmount();
        data = { status: "CONFIRMED", confirmedAt: new Date(), partnerRef: e.partnerRef };
        break;
      case "pledge.cancelled":
        if (p.status !== "PLEDGED") throw conflict();
        data = { status: "CANCELLED", partnerRef: e.partnerRef };
        break;
      case "pledge.refunded":
        // After the pool went to the lender the money is no longer there to give back.
        if (
          p.status !== "CONFIRMED" ||
          ["DEPLOYED", "REPAYING", "CLOSED"].includes(campaign.status)
        )
          throw conflict();
        sameAmount();
        data = { status: "REFUNDED" };
        break;
      case "pledge.repaid": {
        // After the full amount is back, a return can still follow.
        if (
          !["CONFIRMED", "REPAID"].includes(p.status) ||
          !["DEPLOYED", "REPAYING"].includes(campaign.status)
        )
          throw conflict();
        await farmersPaidFor(tx, campaign.id, e.amountLe);
        const repaid = p.repaidLe.plus(e.amountLe);
        data = {
          repaidLe: repaid,
          ...(repaid.gte(p.amountLe) ? { status: "REPAID" } : {}),
          paybacks: {
            create: { amountLe: e.amountLe, reference: e.partnerRef, source: "PARTNER_SYSTEM" },
          },
        };
        break;
      }
    }
    await tx.pledge.update({ where: { id: p.id }, data });
    const sum = await tx.pledge.aggregate({
      where: { campaignId: campaign.id, status: { in: ["CONFIRMED", "REPAID"] } },
      _sum: { amountLe: true },
    });
    const raisedLe = sum._sum.amountLe ?? new Prisma.Decimal(0);
    // Target reached: stop taking pledges. A refund before the transfer can open it again.
    const status =
      campaign.status === "LIVE" && raisedLe.gte(campaign.targetLe)
        ? "FUNDED"
        : campaign.status === "FUNDED" && raisedLe.lt(campaign.targetLe)
          ? campaign.closesAt > new Date()
            ? "LIVE"
            : "UNFUNDED"
          : campaign.status;
    await tx.campaign.update({ where: { id: campaign.id }, data: { raisedLe, status } });
    await audit(tx, {
      actor: null,
      action: e.type,
      entity: "Pledge",
      entityId: p.id,
      after: { ref: p.ref, amountLe: e.amountLe, partnerRef: e.partnerRef, eventId: e.eventId },
    });
    return { pledge: p.ref, raisedLe: raisedLe.toFixed(2), campaign: status };
  });
}

/** What the backer sees after coming back from the partner. */
export async function pledgeStatus(ref: string) {
  return prisma.pledge.findUnique({
    where: { ref },
    select: {
      ref: true,
      amountLe: true,
      status: true,
      campaign: {
        select: {
          title: true,
          slug: true,
          partnerOrgId: true,
          partnerOrg: { select: { name: true } },
        },
      },
    },
  });
}

/**
 * The pledge of the person who asks: code and contact must both fit. A wrong code and a wrong
 * contact get the same answer, and tries are limited, so nobody can find out who gave.
 */
export async function ownPledge(input: CheckPledgeInput, ip: string) {
  const data = checkPledgeSchema.parse(input);
  const limits = await Promise.all([
    hitRateLimit(`pledge-check:${ip}`, 40, 3600),
    hitRateLimit(`pledge-check:${data.code}`, 30, 3600),
  ]);
  if (limits.some((l) => !l.allowed))
    throw new AppError("RATE_LIMITED", "Too many attempts. Try again in an hour.");
  const p = await prisma.pledge.findUnique({
    where: { ref: data.code },
    select: {
      id: true,
      ref: true,
      amountLe: true,
      repaidLe: true,
      status: true,
      partnerRef: true,
      createdAt: true,
      backerContact: true,
      paybacks: {
        orderBy: { createdAt: "desc" },
        include: { corrections: { where: { status: "APPROVED" }, orderBy: { decidedAt: "asc" } } },
      },
      problems: { orderBy: { createdAt: "desc" }, take: 10 },
      campaign: {
        select: {
          id: true,
          title: true,
          slug: true,
          status: true,
          raisedLe: true,
          targetLe: true,
          partnerOrgId: true,
          partnerOrg: { select: { name: true } },
        },
      },
    },
  });
  if (!p || contactKey(p.backerContact) !== contactKey(data.contact))
    throw new AppError("NOT_FOUND", "No pledge fits this code and contact. Check both.");
  return p;
}

/** What a backer sees about their own pledge. */
export async function checkPledge(input: CheckPledgeInput, ip: string) {
  const p = await ownPledge(input, ip);
  const impact = await campaignImpact(p.campaign.id);
  return {
    ref: p.ref,
    amountLe: p.amountLe.toFixed(2),
    repaidLe: p.repaidLe.toFixed(2),
    status: p.status,
    partnerRef: p.partnerRef,
    createdAt: p.createdAt.toISOString(),
    partner: p.campaign.partnerOrg.name,
    paybacks: p.paybacks.map((b) => ({
      id: b.id,
      amountLe: b.amountLe.toFixed(2),
      reference: b.reference,
      date: b.createdAt.toISOString(),
      /** What it said first, when it was corrected */
      firstLe: b.corrections[0]?.fromLe.toFixed(2) ?? null,
    })),
    problems: p.problems.map((x) => ({
      id: x.id,
      reason: x.reason,
      message: x.message,
      status: x.status,
      answer: x.answer,
      answerReference: x.answerReference,
      resolution: x.resolution,
      date: x.createdAt.toISOString(),
    })),
    campaign: {
      title: p.campaign.title,
      slug: p.campaign.slug,
      status: p.campaign.status,
      raisedLe: p.campaign.raisedLe.toFixed(2),
      targetLe: p.campaign.targetLe.toFixed(2),
      /** Null while so few farmers borrowed that the number could point at one of them. */
      farmersRepaidPct: impact.farmers >= MIN_GROUP ? impact.repaidPct : null,
    },
  };
}
export type PledgeCheck = Awaited<ReturnType<typeof checkPledge>>;

/** Demo only: plays the partner's payment page. No money moves. */
export async function demoCheckout(ref: string, pay: boolean) {
  if (!isDemoMode()) throw forbidden();
  const p = await pledgeStatus(ref);
  if (!p) throw notFound("Pledge");
  const partner = await prisma.partnerProfile.findUnique({
    where: { orgId: p.campaign.partnerOrgId },
  });
  if (partner?.checkoutUrl) throw forbidden(); // a real partner page exists
  await handlePledgeEvent(p.campaign.partnerOrgId, {
    eventId: `demo:${ref}`,
    type: pay ? "pledge.confirmed" : "pledge.cancelled",
    pledgeRef: ref,
    partnerRef: `DEMO-${ref}`,
    amountLe: p.amountLe.toFixed(2),
  });
}

export interface PledgeFilter {
  campaign?: string;
  status?: string;
  /** Part of the pledge code, or of the partner's payment reference. */
  q?: string;
  page?: number;
}
/** Who gave the money is known to the partner that holds it (and SaloneFarm), not to the co-op. */
export const seesBackers = (actor: Actor) =>
  can(actor, "campaign.service") || actor.role === "SUPER_ADMIN";

/** Pledges to the campaigns the reader may see: one page, and totals of everything that matches. */
export async function searchPledges(actor: Actor, f: PledgeFilter, pageSize = 25) {
  const names = seesBackers(actor);
  if (!names && !can(actor, "campaign.create") && actor.role !== "COOP_STAFF") throw forbidden();
  const campaigns = await prisma.campaign.findMany({
    where: campaignScope(actor),
    orderBy: { createdAt: "desc" },
    select: { id: true, ref: true, title: true, status: true },
  });
  const status = Object.values(PledgeStatus).find((x) => x === f.status);
  const q = typeof f.q === "string" ? f.q.trim().slice(0, 100) : "";
  const has = { contains: q, mode: "insensitive" as const };
  const scope: Prisma.PledgeWhereInput = {
    ...(q ? { OR: [{ ref: has }, ...(names ? [{ partnerRef: has }] : [])] } : {}),
    campaignId: f.campaign
      ? { in: campaigns.filter((c) => c.id === f.campaign).map((c) => c.id) }
      : { in: campaigns.map((c) => c.id) },
  };
  const where = { ...scope, ...(status ? { status } : {}) };
  const total = await prisma.pledge.count({ where });
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, Math.floor(f.page || 1)), pages);
  const [items, sums] = await Promise.all([
    prisma.pledge.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        ref: true,
        amountLe: true,
        repaidLe: true,
        status: true,
        createdAt: true,
        campaign: { select: { id: true, ref: true, title: true, status: true } },
        partnerRef: names,
        backerName: names,
        backerContact: names,
      },
    }),
    prisma.pledge.groupBy({
      by: ["status"],
      where: scope,
      _count: true,
      _sum: { amountLe: true, repaidLe: true },
    }),
  ]);
  const sum = (list: PledgeStatus[], field: "amountLe" | "repaidLe" = "amountLe") =>
    sums
      .filter((x) => list.includes(x.status))
      .reduce((a, x) => a.plus(x._sum[field] ?? 0), new Prisma.Decimal(0))
      .toFixed(2);
  return {
    campaigns,
    items,
    names,
    total,
    page,
    pages,
    totals: {
      paidLe: sum(["CONFIRMED", "REPAID"]),
      waitingLe: sum(["PLEDGED"]),
      refundedLe: sum(["REFUNDED"]),
      paidBackLe: sum(["CONFIRMED", "REPAID"], "repaidLe"),
    },
  };
}
