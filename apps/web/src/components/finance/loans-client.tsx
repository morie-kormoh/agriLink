"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { CheckIcon, FileTextIcon, Loader2Icon, UmbrellaIcon } from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import { Input } from "@agrilink/ui/components/input";
import { Label } from "@agrilink/ui/components/label";
import { toast } from "@agrilink/ui/components/sonner";

import { Checkbox } from "@agrilink/ui/components/misc";
import { formatLe } from "@agrilink/validation";
import { acceptOfferAction, applyLoanAction, disclosureAction } from "@/app/actions/finance";
import { loanCoverOffersAction } from "@/app/actions/partners";
import { PinConfirm } from "./pin-confirm";

export interface LoanCover {
  id: string;
  name: string;
  insurer: string;
  premiumLe: string;
  sumInsuredLe: string;
  lines: string[];
}

/**
 * Insurance next to a loan (module 12 §5): never ticked for the farmer, own terms, and the loan is
 * the same without it.
 */
function CoverChoice({
  covers,
  value,
  onChange,
}: {
  covers: LoanCover[];
  value: string | undefined;
  onChange: (id: string | undefined) => void;
}) {
  const t = useTranslations("insurance");
  if (!covers.length) return null;
  return (
    <fieldset className="space-y-2 rounded-lg border p-3 text-sm">
      <legend className="flex items-center gap-1.5 px-1 font-semibold">
        <UmbrellaIcon className="size-4" aria-hidden /> {t("addTitle")}
      </legend>
      <p className="text-muted-foreground">{t("addOptional")}</p>
      {covers.map((c) => (
        <div key={c.id} className="space-y-2">
          <label className="flex min-h-11 items-center gap-3">
            <Checkbox
              checked={value === c.id}
              onCheckedChange={(on) => onChange(on === true ? c.id : undefined)}
            />
            <span>
              {t("addLabel", {
                name: c.name,
                insurer: c.insurer,
                premium: formatLe(c.premiumLe),
              })}
            </span>
          </label>
          {value === c.id ? <Terms lines={c.lines} /> : null}
        </div>
      ))}
    </fieldset>
  );
}

/** Accept an offer from a lender, with or without insurance. */
export function AcceptOffer({
  loanId,
  lines,
  covers,
}: {
  loanId: string;
  lines: string[] | null;
  covers: LoanCover[];
}) {
  const t = useTranslations("credit");
  const [cover, setCover] = useState<string | undefined>();
  return (
    <PinConfirm
      label={t("accept")}
      icon={<CheckIcon />}
      title={t("accept")}
      action={acceptOfferAction.bind(null, loanId, cover)}
      successMessage={t("offerAccepted")}
    >
      {lines ? <Terms lines={lines} /> : null}
      <CoverChoice covers={covers} value={cover} onChange={setCover} />
    </PinConfirm>
  );
}

/** Amount → read the plain-language terms → confirm with PIN. */
export function ApplyForm({
  productId,
  limitLe,
  minLe,
  lender,
}: {
  productId: string;
  limitLe: string;
  minLe: string;
  lender: string;
}) {
  const t = useTranslations("credit");
  const [amount, setAmount] = useState(limitLe);
  const [terms, setTerms] = useState<{ lines: string[]; totalLe: string } | null>(null);
  const [covers, setCovers] = useState<LoanCover[]>([]);
  const [cover, setCover] = useState<string | undefined>();
  const [open, setOpen] = useState(false);
  const [loading, start] = useTransition();
  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="space-y-1">
        <Label htmlFor={`amt-${productId}`}>{t("amount")}</Label>
        <Input
          id={`amt-${productId}`}
          type="number"
          inputMode="decimal"
          min={minLe}
          max={limitLe}
          step="1"
          className="w-36"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </div>
      <Button
        disabled={
          loading || !amount || Number(amount) < Number(minLe) || Number(amount) > Number(limitLe)
        }
        onClick={() =>
          start(async () => {
            const [r, c] = await Promise.all([
              disclosureAction(productId, amount),
              loanCoverOffersAction(productId, amount),
            ]);
            if (!r.ok) return void toast.error(r.error);
            // A new amount is a new premium: choose again.
            setCover(undefined);
            setCovers(c.ok ? c.data : []);
            setTerms({ lines: r.data.lines, totalLe: r.data.totalLe });
            setOpen(true);
          })
        }
      >
        {loading ? <Loader2Icon className="animate-spin" /> : <FileTextIcon />} {t("readTerms")}
      </Button>
      <PinConfirm
        hideTrigger
        open={open}
        onOpenChange={setOpen}
        label={t("apply")}
        title={t("terms")}
        action={applyLoanAction.bind(null, productId, amount, cover)}
        successMessage={t("applied")}
      >
        {terms ? <Terms lines={terms.lines} note={t("applySharing", { lender })} /> : null}
        <CoverChoice covers={covers} value={cover} onChange={setCover} />
      </PinConfirm>
    </div>
  );
}

export function Terms({ lines, note }: { lines: string[]; note?: string }) {
  return (
    <div className="bg-muted space-y-2 rounded-lg p-3 text-sm">
      <p className="font-semibold">{lines[0]}</p>
      <ul className="list-disc space-y-1 pl-5">
        {lines.slice(1).map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      {note ? <p className="text-muted-foreground text-xs">{note}</p> : null}
    </div>
  );
}
