import { v1 } from "@/server/api/v1";
import { testPaymentAccount } from "@/server/payments/accounts";

/** POST /payment-accounts/{id}/test — signed GET /balance to prove the keys work. */
export const POST = v1<{ id: string }>(async ({ current, params }) => ({
  data: await testPaymentAccount(current.actor, params.id),
}));
