"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Loader2Icon } from "lucide-react";
import { StatusBadge } from "@agrilink/ui/components/blocks";
import { Button } from "@agrilink/ui/components/button";
import { Input } from "@agrilink/ui/components/input";
import { Label } from "@agrilink/ui/components/label";
import { Progress } from "@agrilink/ui/components/misc";
import { formatLe } from "@agrilink/validation";
import { checkPledgeAction } from "@/app/actions/partners";
import { formatDate, percent } from "@/lib/format";
import { problem } from "@/lib/problem";
import type { PledgeCheck } from "@/server/funding/pledges";
import { PledgeProblems } from "./report-problem";
import { campaignTone, pledgeTone } from "./tones";

/** The contact is sent in the request body, never in the address. */
export function CheckPledge({ code }: { code: string }) {
  const t = useTranslations("fund.check");
  const tf = useTranslations("fund");
  const [f, setF] = useState({ code, contact: "" });
  const [found, setFound] = useState<PledgeCheck | null>(null);
  // The contact that opened the pledge, whatever is typed in the field afterwards.
  const [contact, setContact] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <form
        className="bg-card space-y-4 rounded-xl border p-5"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await checkPledgeAction(f);
            setError(r.ok ? null : problem(r));
            setFound(r.ok ? r.data : null);
            setContact(f.contact);
          });
        }}
      >
        <div className="space-y-1">
          <Label htmlFor="cp-code">{t("code")}</Label>
          <Input
            id="cp-code"
            required
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="PLG-1A2B3C4D5E"
            value={f.code}
            onChange={(e) => setF({ ...f, code: e.target.value })}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="cp-contact">{tf("contact")}</Label>
          <Input
            id="cp-contact"
            required
            value={f.contact}
            onChange={(e) => setF({ ...f, contact: e.target.value })}
          />
          <p className="text-muted-foreground text-xs">{t("contactHint")}</p>
        </div>
        {error ? (
          <p role="alert" className="text-kola text-sm">
            {error}
          </p>
        ) : null}
        <Button type="submit" size="lg" className="w-full" disabled={pending}>
          {pending ? <Loader2Icon className="animate-spin" /> : null} {t("submit")}
        </Button>
      </form>
      <div aria-live="polite">
        {found ? <Result key={found.ref} p={found} contact={contact} onChange={setFound} /> : null}
      </div>
    </>
  );
}

function Result({
  p,
  contact,
  onChange,
}: {
  p: PledgeCheck;
  contact: string;
  onChange: (p: PledgeCheck) => void;
}) {
  const t = useTranslations("fund.check");
  const tf = useTranslations("fund");
  const tc = useTranslations("campaigns");
  const c = p.campaign;
  const extra = Number(p.repaidLe) - Number(p.amountLe);
  // From the moment the money is lent, being paid back is what counts.
  const lent =
    ["CONFIRMED", "REPAID"].includes(p.status) &&
    ["DEPLOYED", "REPAYING", "CLOSED"].includes(c.status);
  const rows: [string, string][] = [
    [tf("amount"), formatLe(p.amountLe)],
    [t("paidBack"), formatLe(p.repaidLe)],
    [t("date"), formatDate(p.createdAt)],
    ...(p.partnerRef
      ? [[t("partnerRef", { partner: p.partner }), p.partnerRef] as [string, string]]
      : []),
  ];
  return (
    <section className="bg-card space-y-5 rounded-xl border p-5">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-mono font-bold">{p.ref}</h2>
          <StatusBadge tone={pledgeTone(p.status)}>{tc(`pledgeStatus.${p.status}`)}</StatusBadge>
        </div>
        <p>{t(`status.${p.status}`, { partner: p.partner })}</p>
        {extra > 0 ? <p>{t("extra", { amount: formatLe(extra) })}</p> : null}
        {p.status === "CONFIRMED" && c.status === "CLOSED" ? (
          <p className="font-semibold">{t("notBack", { amount: formatLe(-extra) })}</p>
        ) : null}
      </div>
      {lent ? (
        <div className="bg-secondary space-y-2 rounded-lg p-4">
          <p className="flex justify-between gap-2 font-semibold tabular-nums">
            <span>{t("backOf", { back: formatLe(p.repaidLe), amount: formatLe(p.amountLe) })}</span>
            <span>{percent(Number(p.repaidLe), Number(p.amountLe))}</span>
          </p>
          <Progress
            aria-label={t("paidBack")}
            value={Math.min(100, (Number(p.repaidLe) / Number(p.amountLe)) * 100)}
          />
          {p.status === "CONFIRMED" && c.status !== "CLOSED" ? (
            <p className="text-sm">
              {c.farmersRepaidPct === null
                ? t("fromFarmers")
                : t("fromFarmersPct", { pct: c.farmersRepaidPct })}
            </p>
          ) : null}
        </div>
      ) : null}
      <dl className="grid grid-cols-2 gap-4 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="font-semibold break-words tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      {p.paybacks.length ? (
        <div className="space-y-2 border-t pt-4">
          <h3 className="font-semibold">{t("paybacks")}</h3>
          <ul className="divide-y text-sm">
            {p.paybacks.map((b) => (
              <li key={b.id} className="flex items-start justify-between gap-3 py-2">
                <span className="min-w-0 break-words">
                  {formatDate(b.date)}
                  {b.reference ? (
                    <span className="text-muted-foreground block">
                      {t("paybackRef", { ref: b.reference })}
                    </span>
                  ) : null}
                  {b.firstLe ? (
                    <span className="text-muted-foreground block">
                      {t("correctedFrom", { amount: formatLe(b.firstLe) })}
                    </span>
                  ) : null}
                </span>
                <b className="shrink-0 tabular-nums">{formatLe(b.amountLe)}</b>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="space-y-2 border-t pt-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <Link href={`/fund/${c.slug}`} className="text-primary font-semibold hover:underline">
            {c.title}
          </Link>
          <StatusBadge tone={campaignTone(c.status)}>{tc(`status.${c.status}`)}</StatusBadge>
        </div>
        <Progress
          aria-label={tc("raised")}
          value={Math.min(100, (Number(c.raisedLe) / Number(c.targetLe)) * 100)}
        />
        <p className="flex justify-between gap-2 text-sm tabular-nums">
          <span>
            {tf("raisedOf", { raised: formatLe(c.raisedLe), target: formatLe(c.targetLe) })}
          </span>
          <span>{percent(Number(c.raisedLe), Number(c.targetLe))}</span>
        </p>
      </div>
      <p className="text-muted-foreground text-sm">{t("help", { partner: p.partner })}</p>
      <PledgeProblems p={p} contact={contact} onChange={onChange} />
    </section>
  );
}
