import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { CheckCircle2Icon, ClockIcon, XCircleIcon } from "lucide-react";
import { prisma } from "@agrilink/db";
import { formatLe } from "@agrilink/validation";
import { Button } from "@agrilink/ui/components/button";

export const dynamic = "force-dynamic";

/**
 * Where TenkiPay Checkout sends the farmer back. Shows only the status and amount for the ref —
 * no names or account details — so it is safe without signing in.
 */
export default async function PayResultPage({
  params,
  searchParams,
}: {
  params: Promise<{ ref: string }>;
  searchParams: Promise<{ result?: string }>;
}) {
  const [{ ref }, { result }] = await Promise.all([params, searchParams]);
  const t = await getTranslations("tenkipay");
  const c = /^COL-\d{6}$/.test(ref)
    ? await prisma.collection.findUnique({
        where: { ref },
        select: { ref: true, status: true, amountLe: true },
      })
    : null;
  const state = !c
    ? "failed"
    : c.status === "SUCCESS"
      ? "paid"
      : c.status === "FAILED" || c.status === "CANCELLED"
        ? "failed"
        : result === "cancelled"
          ? "cancelled"
          : "pending";
  const Icon = state === "paid" ? CheckCircle2Icon : state === "pending" ? ClockIcon : XCircleIcon;
  return (
    <div className="space-y-4 text-center">
      <Icon
        className={`mx-auto size-14 ${state === "paid" ? "text-primary" : state === "pending" ? "text-teal" : "text-kola"}`}
      />
      <h1 className="text-2xl font-bold">{t("payTitle", { ref })}</h1>
      {c ? (
        <p className="font-display text-3xl font-bold">{formatLe(c.amountLe.toFixed(2))}</p>
      ) : null}
      <p className="text-muted-foreground">
        {state === "paid"
          ? t("payPaid")
          : state === "pending"
            ? t("payPending")
            : state === "cancelled"
              ? t("payCancelled")
              : t("payFailed")}
      </p>
      <Button asChild variant="outline">
        <Link href="/">{t("backHome")}</Link>
      </Button>
    </div>
  );
}
