import "server-only";
import { prisma } from "@agrilink/db";
import type { Actor } from "@agrilink/validation/permissions";
import type { Chart } from "@/lib/analytics";
import { forbidden } from "../errors";
import { periodFor } from "./period";

const PARTS = ["FARMER_WALLET", "LOAN_REPAYMENT", "SAVINGS", "COOP_DUES", "INSURANCE_PREMIUM"];

/** The farmer's own sales money of the last 12 months, by where it went. */
export async function myMoney(actor: Actor): Promise<Chart> {
  if (actor.role !== "FARMER" || !actor.farmerId) throw forbidden();
  const period = periodFor("12m");
  const splits = await prisma.paymentSplit.findMany({
    where: {
      status: "SUCCESS",
      payment: {
        farmerId: actor.farmerId,
        type: "BUYER_TO_FARMER",
        createdAt: { gte: period.from, lte: period.to },
      },
    },
    select: { type: true, amountLe: true, payment: { select: { createdAt: true } } },
  });
  const rows = period.buckets.map((label) => ({ label, values: PARTS.map(() => 0) }));
  for (const s of splits) {
    const row = rows.find((r) => r.label.startsWith(s.payment.createdAt.toISOString().slice(0, 7)));
    const part = PARTS.indexOf(s.type);
    if (row && part >= 0) row.values[part]! += s.amountLe.toNumber();
  }
  return {
    key: "myMoney",
    kind: "stack",
    unit: "le",
    series: PARTS.map((p) => ({ t: `analytics.split.${p}` })),
    rows,
  };
}
