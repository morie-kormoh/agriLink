"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CheckIcon, Loader2Icon, SaveIcon, SendIcon, Undo2Icon } from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import { Input } from "@agrilink/ui/components/input";
import { Label } from "@agrilink/ui/components/label";
import { Checkbox } from "@agrilink/ui/components/misc";
import { NativeSelect } from "@agrilink/ui/components/native-select";
import { toast } from "@agrilink/ui/components/sonner";
import { Textarea } from "@agrilink/ui/components/textarea";
import { formatLe } from "@agrilink/validation";
import {
  finishCampaignAction,
  markDeployedAction,
  reviewCampaignAction,
  saveCampaignAction,
  submitCampaignAction,
} from "@/app/actions/partners";
import { problem } from "@/lib/problem";

type Result = { ok: true } | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

function useGo() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = (fn: () => Promise<Result>, ok: string) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) return void toast.error(problem(r));
      toast.success(ok);
      router.refresh();
    });
  return { pending, start, go, router };
}

export interface CampaignValue {
  title: string;
  story: string;
  targetLe: string;
  expectedReturnPct: string;
  riskDisclosure: string;
  partnerOrgId: string;
  loanProductId: string;
  opensAt: string;
  closesAt: string;
}

export function CampaignForm({
  id,
  initial,
  partners,
  products,
}: {
  id?: string;
  initial: CampaignValue;
  partners: { id: string; name: string }[];
  products: { id: string; name: string }[];
}) {
  const t = useTranslations("campaigns");
  const { pending, start, router } = useGo();
  const [f, setF] = useState(initial);
  const bind = (k: keyof CampaignValue) => ({
    id: `c-${k}`,
    value: f[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setF({ ...f, [k]: e.target.value }),
  });
  const label = (k: keyof CampaignValue, hint?: string) => (
    <Label htmlFor={`c-${k}`} className="flex-col items-start gap-0.5">
      {t(`f.${k}`)}
      {hint ? <span className="text-muted-foreground font-normal">{hint}</span> : null}
    </Label>
  );
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          // The closing day still counts.
          const r = await saveCampaignAction({ ...f, closesAt: `${f.closesAt}T23:59:59Z` }, id);
          if (!r.ok) return void toast.error(problem(r));
          toast.success(t("saved"));
          router.push(`/coop/campaigns/${r.data.id}`);
          router.refresh();
        });
      }}
    >
      <div className="space-y-1">
        {label("title")}
        <Input required minLength={8} maxLength={90} {...bind("title")} />
      </div>
      <div className="space-y-1">
        {label("story", t("storyHint"))}
        <Textarea required minLength={80} rows={7} {...bind("story")} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1">
          {label("targetLe")}
          <Input required inputMode="decimal" {...bind("targetLe")} />
        </div>
        <div className="space-y-1">
          {label("expectedReturnPct")}
          <Input type="number" min="0" max="50" step="0.1" {...bind("expectedReturnPct")} />
        </div>
        <div className="space-y-1">
          {label("partnerOrgId")}
          <NativeSelect required {...bind("partnerOrgId")}>
            <option value="">{t("choose")}</option>
            {partners.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1">
          {label("loanProductId")}
          <NativeSelect required {...bind("loanProductId")}>
            <option value="">{t("choose")}</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1">
          {label("opensAt")}
          <Input type="date" required {...bind("opensAt")} />
        </div>
        <div className="space-y-1">
          {label("closesAt")}
          <Input type="date" required {...bind("closesAt")} />
        </div>
      </div>
      <div className="space-y-1">
        {label("riskDisclosure", t("riskHint"))}
        <Textarea required minLength={80} rows={5} {...bind("riskDisclosure")} />
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? <Loader2Icon className="animate-spin" /> : <SaveIcon />} {t("saveDraft")}
      </Button>
    </form>
  );
}

export function SubmitCampaign({ id }: { id: string }) {
  const t = useTranslations("campaigns");
  const { pending, go } = useGo();
  return (
    <Button disabled={pending} onClick={() => go(() => submitCampaignAction(id), t("sent"))}>
      <SendIcon /> {t("send")}
    </Button>
  );
}

/** Partner or lender: agree, or send back with what must change. */
export function ReviewCampaign({ id }: { id: string }) {
  const t = useTranslations("campaigns");
  const { pending, go } = useGo();
  const [note, setNote] = useState("");
  return (
    <div className="space-y-3">
      <Button
        disabled={pending}
        onClick={() => go(() => reviewCampaignAction(id, "APPROVE"), t("approved"))}
      >
        <CheckIcon /> {t("approve")}
      </Button>
      <div className="space-y-1">
        <Label htmlFor="review-note">{t("returnNote")}</Label>
        <Textarea
          id="review-note"
          rows={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
      <Button
        variant="outline"
        disabled={pending || note.trim().length < 5}
        onClick={() => go(() => reviewCampaignAction(id, "RETURN", note), t("returned"))}
      >
        <Undo2Icon /> {t("return")}
      </Button>
    </div>
  );
}

export function DeployCampaign({ id }: { id: string }) {
  const t = useTranslations("campaigns");
  const { pending, go } = useGo();
  const [ref, setRef] = useState("");
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        go(() => markDeployedAction(id, ref), t("deployed"));
      }}
    >
      <div className="space-y-1">
        <Label htmlFor="deploy-ref">{t("transferRef")}</Label>
        <Input
          id="deploy-ref"
          required
          minLength={3}
          maxLength={80}
          value={ref}
          onChange={(e) => setRef(e.target.value)}
        />
      </div>
      <Button type="submit" disabled={pending}>
        {t("markDeployed")}
      </Button>
    </form>
  );
}

export function FinishCampaign({
  id,
  owedLe,
  backers,
}: {
  id: string;
  /** What backers have not got back yet; "0.00" when all is paid. */
  owedLe: string;
  backers: number;
}) {
  const t = useTranslations("campaigns");
  const { pending, go } = useGo();
  const [sure, setSure] = useState(false);
  const owed = Number(owedLe) > 0;
  return (
    <div className="space-y-3">
      {owed ? (
        <div className="border-gold bg-gold/15 space-y-3 rounded-xl border p-4">
          <p className="font-semibold">
            {t("owedTitle", { amount: formatLe(owedLe), n: backers })}
          </p>
          <p>{t("owedBody")}</p>
          <label className="flex items-start gap-3">
            <Checkbox
              className="mt-0.5"
              checked={sure}
              onCheckedChange={(c) => setSure(c === true)}
            />
            {t("owedAccept", { amount: formatLe(owedLe) })}
          </label>
        </div>
      ) : null}
      <Button
        variant="outline"
        disabled={pending || (owed && !sure)}
        onClick={() => {
          if (window.confirm(t("finishConfirm")))
            go(() => finishCampaignAction(id, owedLe), t("finished"));
        }}
      >
        <CheckIcon /> {t("finish")}
      </Button>
    </div>
  );
}
