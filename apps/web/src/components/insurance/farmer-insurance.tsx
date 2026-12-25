import { getLocale, getTranslations } from "next-intl/server";
import { UmbrellaIcon, XIcon } from "lucide-react";
import { EmptyState, PageHeader, StatusBadge } from "@agrilink/ui/components/blocks";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@agrilink/ui/components/card";
import { Progress } from "@agrilink/ui/components/misc";
import { formatLe } from "@agrilink/validation";
import type { Actor } from "@agrilink/validation/permissions";
import { cancelPolicyAction, enrolPolicyAction } from "@/app/actions/partners";
import { Terms } from "@/components/finance/loans-client";
import { PinConfirm } from "@/components/finance/pin-confirm";
import { formatDate as day } from "@/lib/format";
import { myInsurance } from "@/server/insurance/policies";
import { paymentMode } from "@/server/payments/adapters";
import { PayPremiumNow } from "./pay-premium";
import { policyTone } from "./tones";

/** What the farmer is covered for, what was paid out, and what they can buy (module 12 §5). */
export async function FarmerInsurance({ actor }: { actor: Actor }) {
  const t = await getTranslations("insurance");
  const kri = (await getLocale()) === "kri";
  const { policies, offers } = await myInsurance(actor);
  const payLinks = paymentMode() === "tenkipay";
  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
      <div className="space-y-6">
        {policies.map((p) => {
          const terms = p.disclosure as { en: string[]; kri: string[] };
          const left = p.premiumLe.minus(p.premiumPaidLe);
          const waiting = p.status === "QUOTED";
          return (
            <Card key={p.id}>
              <CardHeader>
                <CardTitle className="flex flex-wrap items-center gap-2">
                  <UmbrellaIcon className="text-indigo size-5 dark:text-white" aria-hidden />
                  {p.product.name}
                  <StatusBadge tone={policyTone(p.status)}>{t(`status.${p.status}`)}</StatusBadge>
                </CardTitle>
                <CardDescription>
                  {p.product.insurerOrg.name} · {p.ref} ·{" "}
                  {t("cover", { from: day(p.coverFrom), to: day(p.coverTo) })}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                <p>
                  {t("maxPay")}:{" "}
                  <b className="tabular-nums">{formatLe(p.sumInsuredLe.toFixed(2))}</b>
                </p>
                {p.loan ? (
                  <p className="text-muted-foreground">{t("fromLoan", { ref: p.loan.ref })}</p>
                ) : waiting ? (
                  <div className="space-y-2">
                    <p>
                      {t("premiumPaid", {
                        paid: formatLe(p.premiumPaidLe.toFixed(2)),
                        total: formatLe(p.premiumLe.toFixed(2)),
                        date: day(p.product.enrolBy),
                      })}
                    </p>
                    <Progress
                      aria-label={t("premium")}
                      value={p.premiumPaidLe.div(p.premiumLe).mul(100).toNumber()}
                    />
                    {payLinks ? <PayPremiumNow policyId={p.id} leftLe={left.toFixed(2)} /> : null}
                  </div>
                ) : null}
                {p.refundedLe.gt(0) ? (
                  <p>{t("refunded", { amount: formatLe(p.refundedLe.toFixed(2)) })}</p>
                ) : null}
                {p.claims.length ? (
                  <ul className="divide-y rounded-lg border">
                    {p.claims.map((c) => (
                      <li key={c.id} className="flex items-center justify-between gap-3 p-3">
                        <span>
                          {t(`claimStatus.${c.status}`)} · {c.triggerEvent.period}
                        </span>
                        <b className="tabular-nums">{formatLe(c.amountLe.toFixed(2))}</b>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <details>
                  <summary className="text-primary min-h-11 cursor-pointer py-3 font-semibold">
                    {t("showTerms")}
                  </summary>
                  <Terms lines={kri ? terms.kri : terms.en} />
                </details>
                {waiting && !p.loan ? (
                  <PinConfirm
                    label={t("cancel")}
                    icon={<XIcon />}
                    size="sm"
                    variant="outline"
                    title={t("cancelTitle")}
                    description={t("cancelBody")}
                    action={cancelPolicyAction.bind(null, p.id)}
                    successMessage={t("cancelled")}
                  />
                ) : null}
              </CardContent>
            </Card>
          );
        })}

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">{t("offers")}</h2>
          {offers.length ? (
            <div className="grid gap-4 md:grid-cols-2">
              {offers.map((o) => (
                <Card key={o.productId}>
                  <CardHeader>
                    <CardTitle>{o.name}</CardTitle>
                    <CardDescription>{o.insurer}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <Terms lines={kri ? o.kri : o.en} />
                    <PinConfirm
                      label={t("buy", { premium: formatLe(o.premiumLe) })}
                      icon={<UmbrellaIcon />}
                      title={o.name}
                      action={enrolPolicyAction.bind(null, o.productId)}
                      successMessage={t("agreed")}
                    >
                      <Terms lines={kri ? o.kri : o.en} />
                    </PinConfirm>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <EmptyState icon={UmbrellaIcon} title={t("noOffers")} description={t("noOffersHint")} />
          )}
        </section>
      </div>
    </>
  );
}
