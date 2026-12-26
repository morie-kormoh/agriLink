import { prisma } from "@agrilink/db";
import { csvResponse } from "@/lib/csv";
import { api } from "@/server/api";
import { audit } from "@/server/audit";
import { requireActor } from "@/server/auth/actor";
import { insurancePolicies } from "@/server/insurance/products";

export const dynamic = "force-dynamic";

/** Policies for the insurer's own books, with the ledger balance to reconcile against. */
export const GET = api(async () => {
  const { actor } = await requireActor(["INSURER", "SUPER_ADMIN"]);
  const rows = await insurancePolicies(actor);
  await audit(prisma, {
    actor,
    action: "insurance.policies_exported",
    entity: "Organization",
    entityId: actor.orgId ?? "",
    after: { rows: rows.length },
  });
  return csvResponse(
    "policies",
    [
      "policy",
      "product",
      "salonefarm_id",
      "farmer",
      "district",
      "status",
      "cover_from",
      "cover_to",
      "sum_insured_le",
      "premium_le",
      "premium_paid_le",
      "refunded_le",
      "claims_paid_le",
      "ledger_premium_le",
      "matches",
    ],
    rows.map((r) => [
      r.ref,
      r.product,
      r.agrilinkId,
      r.farmer,
      r.district,
      r.status,
      r.coverFrom,
      r.coverTo,
      r.sumInsuredLe,
      r.premiumLe,
      r.paidLe,
      r.refundedLe,
      r.claimsPaidLe,
      r.ledgerLe,
      r.matches ? "yes" : "no",
    ]),
  );
});
