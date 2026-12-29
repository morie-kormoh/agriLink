"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { HandCoinsIcon, Loader2Icon } from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@agrilink/ui/components/dialog";
import { Input } from "@agrilink/ui/components/input";
import { Label } from "@agrilink/ui/components/label";
import { NativeSelect } from "@agrilink/ui/components/native-select";
import { toast } from "@agrilink/ui/components/sonner";
import { formatLe } from "@agrilink/validation";
import {
  previewCampaignPaybackAction,
  recordCampaignPaybackAction,
  recordPledgePaybackAction,
} from "@/app/actions/partners";
import { problem } from "@/lib/problem";

function Field({ label, ...props }: { label: string } & React.ComponentProps<typeof Input>) {
  const id = useId();
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} required {...props} />
    </div>
  );
}
const ErrorLine = ({ text }: { text: string | null }) =>
  text ? (
    <p role="alert" className="text-kola text-sm">
      {text}
    </p>
  ) : null;

/** One backer: what the partner paid them. */
export function PledgePayback({ id, code, backer }: { id: string; code: string; backer: string }) {
  const t = useTranslations("campaigns.payback");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ amountLe: "", reference: "" });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        setError(null);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="link" size="sm" className="h-auto min-h-0 p-0 text-xs">
          {t("record")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await recordPledgePaybackAction(id, f);
              if (!r.ok) return setError(problem(r));
              toast.success(t("saved"));
              setOpen(false);
              setF({ amountLe: "", reference: "" });
              router.refresh();
            });
          }}
        >
          <DialogHeader>
            <DialogTitle>{t("record")}</DialogTitle>
            <DialogDescription>{t("oneBody", { backer, code })}</DialogDescription>
          </DialogHeader>
          <Field
            label={t("amount")}
            inputMode="decimal"
            value={f.amountLe}
            onChange={(e) => setF({ ...f, amountLe: e.target.value })}
          />
          <Field
            label={t("reference")}
            minLength={3}
            maxLength={80}
            value={f.reference}
            onChange={(e) => setF({ ...f, reference: e.target.value })}
          />
          <p className="text-muted-foreground text-sm">{t("later")}</p>
          <ErrorLine text={error} />
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2Icon className="animate-spin" /> : null} {t("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type Preview = {
  totalLe: string;
  seen: string;
  lines: { ref: string; name: string; amountLe: string }[];
};

/** All backers of a campaign: a total, shared by what each one gave. The shares are shown first. */
export function CampaignPayback({
  campaigns,
  campaignId = "",
  disabled,
}: {
  campaigns: { id: string; title: string }[];
  campaignId?: string;
  disabled?: boolean;
}) {
  const t = useTranslations("campaigns.payback");
  const tc = useTranslations("campaigns");
  const router = useRouter();
  const selectId = useId();
  const first = campaigns.some((c) => c.id === campaignId) ? campaignId : (campaigns[0]?.id ?? "");
  const empty = { campaignId: first, amountLe: "", reference: "" };
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(empty);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        setError(null);
        setPreview(null);
        if (o) setF(empty);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" disabled={disabled}>
          <HandCoinsIcon /> {t("recordAll")}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <form
          className="grid min-w-0 gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            start(async () => {
              if (!preview) {
                const r = await previewCampaignPaybackAction(f.campaignId, f.amountLe);
                return r.ok ? setPreview(r.data) : setError(problem(r));
              }
              const r = await recordCampaignPaybackAction(f.campaignId, {
                amountLe: preview.totalLe,
                reference: f.reference,
                seen: preview.seen,
              });
              if (!r.ok) {
                setError(problem(r));
                return setPreview(null);
              }
              toast.success(t("savedAll", { n: r.data.backers }));
              setOpen(false);
              router.refresh();
            });
          }}
        >
          <DialogHeader>
            <DialogTitle>{t("recordAll")}</DialogTitle>
            <DialogDescription>{t(preview ? "checkBody" : "allBody")}</DialogDescription>
          </DialogHeader>
          {preview ? (
            <>
              <p className="font-semibold">
                {campaigns.find((c) => c.id === f.campaignId)?.title} · {formatLe(preview.totalLe)}
              </p>
              <ul className="max-h-64 divide-y overflow-y-auto rounded-xl border text-sm">
                {preview.lines.map((l) => (
                  <li key={l.ref} className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className="min-w-0">
                      <span className="block truncate">{l.name}</span>
                      <span className="text-muted-foreground block text-xs">{l.ref}</span>
                    </span>
                    <b className="shrink-0 tabular-nums">{formatLe(l.amountLe)}</b>
                  </li>
                ))}
              </ul>
              <p className="text-muted-foreground text-sm">{t("later")}</p>
            </>
          ) : (
            <>
              <div className="space-y-1">
                <Label htmlFor={selectId}>{tc("campaign")}</Label>
                <NativeSelect
                  id={selectId}
                  required
                  value={f.campaignId}
                  onChange={(e) => setF({ ...f, campaignId: e.target.value })}
                >
                  {campaigns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <Field
                label={t("total")}
                inputMode="decimal"
                value={f.amountLe}
                onChange={(e) => setF({ ...f, amountLe: e.target.value })}
              />
              <Field
                label={t("reference")}
                minLength={3}
                maxLength={80}
                value={f.reference}
                onChange={(e) => setF({ ...f, reference: e.target.value })}
              />
            </>
          )}
          <ErrorLine text={error} />
          <DialogFooter>
            {preview ? (
              <Button type="button" variant="outline" onClick={() => setPreview(null)}>
                {t("change")}
              </Button>
            ) : null}
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2Icon className="animate-spin" /> : null}
              {preview ? t("save") : t("check")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
