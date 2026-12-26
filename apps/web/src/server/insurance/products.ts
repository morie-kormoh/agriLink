import "server-only";
import { Prisma, prisma } from "@agrilink/db";
import { insuranceProductSchema, type InsuranceProductInput } from "@agrilink/validation";
import { type Actor, can } from "@agrilink/validation/permissions";
import { audit } from "../audit";
import { AppError, forbidden, notFound } from "../errors";
import { isLicensed } from "../partners/service";

/** Products are set up by SaloneFarm from the signed agreement with the insurer (module 12). */
export async function listInsuranceProducts(actor: Actor) {
  if (!can(actor, "insurance.report")) throw forbidden();
  return prisma.insuranceProduct.findMany({
    where: actor.role === "SUPER_ADMIN" ? {} : { insurerOrgId: actor.orgId ?? "-" },
    orderBy: { createdAt: "desc" },
    include: {
      insurerOrg: { select: { name: true } },
      _count: { select: { policies: true, triggers: true } },
    },
  });
}

export async function getInsuranceProduct(actor: Actor, id: string) {
  if (!can(actor, "insurance.product.manage")) throw forbidden();
  const p = await prisma.insuranceProduct.findUnique({
    where: { id },
    include: { _count: { select: { policies: true } } },
  });
  if (!p) throw notFound("Insurance product");
  return p;
}

export async function saveInsuranceProduct(
  actor: Actor,
  input: InsuranceProductInput,
  id?: string,
) {
  if (!can(actor, "insurance.product.manage")) throw forbidden();
  const { triggerSpec, fixedSumLe, ...d } = insuranceProductSchema.parse(input);
  const insurer = await prisma.organization.findFirst({
    where: { id: d.insurerOrgId, type: "INSURER" },
  });
  if (!insurer) throw notFound("Insurer");
  const data = {
    ...d,
    fixedSumLe: d.sumInsuredRule === "FIXED" ? fixedSumLe! : null,
    triggerSpec: triggerSpec as Prisma.InputJsonValue,
  };
  return prisma.$transaction(async (tx) => {
    let before = null;
    if (id) {
      await tx.$queryRaw`SELECT id FROM "InsuranceProduct" WHERE id = ${id} FOR UPDATE`;
      before = await tx.insuranceProduct.findUnique({
        where: { id },
        include: { _count: { select: { policies: true } } },
      });
      if (!before) throw notFound("Insurance product");
      // People already agreed to these terms with their PIN.
      if (before._count.policies)
        throw new AppError(
          "CONFLICT",
          "Farmers already agreed to these terms. Switch it off and create a new product instead.",
        );
    }
    const saved = id
      ? await tx.insuranceProduct.update({ where: { id }, data })
      : await tx.insuranceProduct.create({ data });
    await audit(tx, {
      actor,
      action: id ? "insurance.product_updated" : "insurance.product_created",
      entity: "InsuranceProduct",
      entityId: saved.id,
      before,
      after: data,
    });
    return saved;
  });
}

export async function setInsuranceProductActive(actor: Actor, id: string, active: boolean) {
  const p = await getInsuranceProduct(actor, id);
  if (active && !(await isLicensed(p.insurerOrgId)))
    throw new AppError(
      "CONFLICT",
      "Check the insurer's licence first (Admin → Partners). Nothing can be sold without it.",
    );
  await prisma.$transaction(async (tx) => {
    await tx.insuranceProduct.update({ where: { id }, data: { active } });
    await audit(tx, {
      actor,
      action: active ? "insurance.product_activated" : "insurance.product_deactivated",
      entity: "InsuranceProduct",
      entityId: id,
    });
  });
}

const reportOrg = (actor: Actor) => {
  if (!can(actor, "insurance.report")) throw forbidden();
  return actor.role === "SUPER_ADMIN" ? {} : { product: { insurerOrgId: actor.orgId ?? "-" } };
};
const dec = (v: Prisma.Decimal | null | undefined) => (v ?? new Prisma.Decimal(0)).toFixed(2);

/** Totals and lists for the insurer (own products) or SaloneFarm (all). */
export async function insuranceReport(actor: Actor) {
  const where = reportOrg(actor);
  const claimWhere = { policy: where };
  const [byStatus, premiums, claims, readings, latest] = await Promise.all([
    prisma.policy.groupBy({ by: ["status"], where, _count: true, _sum: { sumInsuredLe: true } }),
    prisma.policy.aggregate({ where, _sum: { premiumPaidLe: true, refundedLe: true } }),
    prisma.claim.groupBy({
      by: ["status"],
      where: claimWhere,
      _count: true,
      _sum: { amountLe: true },
    }),
    prisma.triggerEvent.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 30,
      include: {
        product: { select: { name: true } },
        district: { select: { name: true } },
        _count: { select: { claims: true } },
      },
    }),
    prisma.claim.findMany({
      where: claimWhere,
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        policy: {
          select: { ref: true, farmer: { select: { agrilinkId: true, fullName: true } } },
        },
        triggerEvent: { select: { period: true, district: { select: { name: true } } } },
      },
    }),
  ]);
  const count = (s: string) => byStatus.find((b) => b.status === s)?._count ?? 0;
  const claim = (s: string) => claims.find((c) => c.status === s);
  return {
    active: count("ACTIVE"),
    waiting: count("QUOTED"),
    lapsed: count("LAPSED"),
    exposureLe: dec(byStatus.find((b) => b.status === "ACTIVE")?._sum.sumInsuredLe),
    premiumsLe: (premiums._sum.premiumPaidLe ?? new Prisma.Decimal(0))
      .minus(premiums._sum.refundedLe ?? 0)
      .toFixed(2),
    claimsPaidLe: dec(claim("PAID")?._sum.amountLe),
    claimsPaid: claim("PAID")?._count ?? 0,
    claimsOpen: (claim("PENDING")?._count ?? 0) + (claim("APPROVED")?._count ?? 0),
    readings,
    latest,
  };
}

/** Every policy with what was paid, next to the ledger. A difference must be looked at. */
export async function insurancePolicies(actor: Actor) {
  const rows = await prisma.policy.findMany({
    where: reportOrg(actor),
    orderBy: { ref: "asc" },
    include: {
      product: { select: { name: true } },
      farmer: {
        select: { agrilinkId: true, fullName: true, district: { select: { name: true } } },
      },
      claims: { where: { status: "PAID" }, select: { amountLe: true } },
    },
  });
  const accounts = await prisma.ledgerAccount.findMany({
    where: { ownerType: "POLICY", ownerId: { in: rows.map((r) => r.id) } },
    select: { ownerId: true, entries: { select: { debitLe: true, creditLe: true } } },
  });
  const ledger = new Map(
    accounts.map((a) => [
      a.ownerId,
      a.entries.reduce((s, e) => s.plus(e.creditLe).minus(e.debitLe), new Prisma.Decimal(0)),
    ]),
  );
  // Refund payments on their way are not in the ledger yet.
  const pending = await prisma.payment.findMany({
    where: { type: "PREMIUM_REFUND", splits: { some: { status: { not: "SUCCESS" } } } },
    select: { grossLe: true, sourceAccountCode: true },
  });
  return rows.map((p) => {
    const way = pending
      .filter((x) => x.sourceAccountCode === `POLICY:${p.id}`)
      .reduce((s, x) => s.plus(x.grossLe), new Prisma.Decimal(0));
    const net = p.premiumPaidLe.minus(p.refundedLe).plus(way);
    const booked = ledger.get(p.id) ?? new Prisma.Decimal(0);
    return {
      id: p.id,
      ref: p.ref,
      product: p.product.name,
      agrilinkId: p.farmer.agrilinkId,
      farmer: p.farmer.fullName,
      district: p.farmer.district.name,
      status: p.status,
      sumInsuredLe: p.sumInsuredLe.toFixed(2),
      premiumLe: p.premiumLe.toFixed(2),
      paidLe: p.premiumPaidLe.toFixed(2),
      refundedLe: p.refundedLe.toFixed(2),
      claimsPaidLe: p.claims.reduce((s, c) => s.plus(c.amountLe), new Prisma.Decimal(0)).toFixed(2),
      coverFrom: p.coverFrom,
      coverTo: p.coverTo,
      ledgerLe: booked.toFixed(2),
      matches: booked.equals(net),
    };
  });
}
