"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { ExternalLinkIcon, Loader2Icon, WalletIcon } from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import { toast } from "@agrilink/ui/components/sonner";
import { formatLe } from "@agrilink/validation";
import { createCollectionAction } from "@/app/actions/payments";

/** Pay what is left of the premium, straight to the insurer (also sent as a link by SMS). */
export function PayPremiumNow({ policyId, leftLe }: { policyId: string; leftLe: string }) {
  const t = useTranslations("tenkipay");
  const [link, setLink] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await createCollectionAction({
              purpose: "INSURANCE_PREMIUM",
              targetId: policyId,
              amountLe: Number(leftLe),
            });
            if (!r.ok) return void toast.error(r.error);
            setLink(r.data.checkoutUrl);
            toast.success(t("linkSent"));
          })
        }
      >
        {pending ? <Loader2Icon className="animate-spin" /> : <WalletIcon />} {t("payNow")}{" "}
        {formatLe(leftLe)}
      </Button>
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
