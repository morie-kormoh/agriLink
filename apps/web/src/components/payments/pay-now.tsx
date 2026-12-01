"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { ExternalLinkIcon, Loader2Icon, WalletIcon } from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import { Input } from "@agrilink/ui/components/input";
import { Label } from "@agrilink/ui/components/label";
import { toast } from "@agrilink/ui/components/sonner";
import { createCollectionAction } from "@/app/actions/payments";

/** Farmer pays a loan instalment through a TenkiPay Checkout link (also sent by SMS). */
export function PayLoanNow({ loanId, outstandingLe }: { loanId: string; outstandingLe: string }) {
  const t = useTranslations("tenkipay");
  const [amount, setAmount] = useState(outstandingLe);
  const [link, setLink] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-2 rounded-xl border p-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-32 flex-1 space-y-1.5">
          <Label htmlFor={`pay-${loanId}`}>{t("payAmount")}</Label>
          <Input
            id={`pay-${loanId}`}
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>
        <Button
          disabled={pending || !(Number(amount) > 0)}
          onClick={() =>
            start(async () => {
              const r = await createCollectionAction({
                purpose: "LOAN_REPAYMENT",
                targetId: loanId,
                amountLe: Number(amount),
              });
              if (!r.ok) return void toast.error(r.error);
              setLink(r.data.checkoutUrl);
              toast.success(t("linkSent"));
            })
          }
        >
          {pending ? <Loader2Icon className="animate-spin" /> : <WalletIcon />} {t("payNow")}
        </Button>
      </div>
      {link ? (
        <a
          href={link}
          target="_blank"
          rel="noreferrer"
          className="text-primary inline-flex items-center gap-1 text-sm font-semibold"
        >
          {t("openLink")} <ExternalLinkIcon className="size-4" />
        </a>
      ) : null}
    </div>
  );
}
