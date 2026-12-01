import { hasPermission, type Actor } from "@agrilink/validation/permissions";
import { listPaymentAccounts } from "@/server/payments/accounts";
import { paymentMode } from "@/server/payments/adapters";
import { env } from "@/server/env";
import { PaymentAccountPanel } from "./payment-account-client";

/** Server wrapper: loads the organisation's TenkiPay accounts (keys masked) for the settings screens. */
export async function PaymentAccountSection({ actor }: { actor: Actor }) {
  const canManage = hasPermission(actor.role, "paymentAccount.manage");
  if (!canManage) return null;
  const accounts = await listPaymentAccounts(actor);
  const base = env().APP_URL.replace(/\/$/, "");
  return (
    <PaymentAccountPanel
      mode={paymentMode()}
      canManage={canManage}
      accounts={accounts.map((a) => ({
        id: a.id,
        environment: a.environment,
        publicKey: a.publicKey,
        walletNumber: a.walletNumber,
        label: a.label,
        active: a.active,
        hasWebhookSecret: a.hasWebhookSecret,
        verifiedAt: a.verifiedAt?.toISOString() ?? null,
        lastError: a.lastError,
        webhookUrl: `${base}${a.webhookPath}`,
      }))}
    />
  );
}
