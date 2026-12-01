import { v1 } from "@/server/api/v1";
import { connectPaymentAccount, listPaymentAccounts } from "@/server/payments/accounts";

/** GET /payment-accounts — the organisation's TenkiPay accounts (keys masked). */
export const GET = v1(async ({ current, query }) => ({
  data: await listPaymentAccounts(current.actor, query.get("orgId") ?? undefined),
}));

/** POST /payment-accounts — connect TenkiPay keys (sandbox or live is decided by the key prefix). */
export const POST = v1(
  async ({ current, body, query }) => ({
    data: await connectPaymentAccount(
      current.actor,
      (await body()) as Parameters<typeof connectPaymentAccount>[1],
      query.get("orgId") ?? undefined,
    ),
  }),
  { status: 201 },
);
