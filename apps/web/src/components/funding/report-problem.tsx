"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Loader2Icon } from "lucide-react";
import { StatusBadge } from "@agrilink/ui/components/blocks";
import { Button } from "@agrilink/ui/components/button";
import { Label } from "@agrilink/ui/components/label";
import { NativeSelect } from "@agrilink/ui/components/native-select";
import { Textarea } from "@agrilink/ui/components/textarea";
import { reportProblemAction } from "@/app/actions/partners";
import { formatDate } from "@/lib/format";
import { problem } from "@/lib/problem";
import type { PledgeCheck } from "@/server/funding/pledges";
import { problemTone } from "./tones";

/** The backer's problems with one pledge, and the form for a new one when none is open. */
export function PledgeProblems({
  p,
  contact,
  onChange,
}: {
  p: PledgeCheck;
  /** As typed to open this pledge: it proves again whose pledge it is. */
  contact: string;
  onChange: (p: PledgeCheck) => void;
}) {
  const t = useTranslations("problems");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // Only what can be true for this pledge.
  const reasons = ["PLEDGED", "CANCELLED"].includes(p.status)
    ? (["NOT_CONFIRMED", "OTHER"] as const)
    : (["PAYBACK_MISSING", "WRONG_AMOUNT", "OTHER"] as const);
  const busy = p.problems.some((x) => x.status !== "SOLVED");
  return (
    <div className="space-y-4 border-t pt-4">
      {p.problems.map((x) => (
        <article key={x.id} className="bg-secondary space-y-2 rounded-lg p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">{t(`reason.${x.reason}`)}</h3>
            <StatusBadge tone={x.status === "OPEN" ? "info" : problemTone(x.status)}>
              {t(`mine.${x.status}`)}
            </StatusBadge>
          </div>
          <p className="text-muted-foreground">{formatDate(x.date)}</p>
          <p className="break-words whitespace-pre-line">{x.message}</p>
          {x.answer ? (
            <p className="break-words whitespace-pre-line">
              <b>{p.partner}:</b> {x.answer}
              {x.answerReference ? (
                <span className="block">{t("proofIs", { ref: x.answerReference })}</span>
              ) : null}
            </p>
          ) : null}
          {x.resolution ? (
            <p className="break-words whitespace-pre-line">
              <b>SaloneFarm:</b> {x.resolution}
            </p>
          ) : null}
        </article>
      ))}
      {busy ? (
        <p className="text-muted-foreground text-sm">{t("lookAgain")}</p>
      ) : open ? (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const d = new FormData(e.currentTarget);
            start(async () => {
              const r = await reportProblemAction({
                code: p.ref,
                contact,
                reason: d.get("reason") as (typeof reasons)[number],
                message: String(d.get("message")),
              });
              if (!r.ok) return setError(problem(r));
              setError(null);
              setOpen(false);
              onChange(r.data);
            });
          }}
        >
          <div className="space-y-1">
            <Label htmlFor="pr-reason">{t("whatIsWrong")}</Label>
            <NativeSelect id="pr-reason" name="reason" required>
              {reasons.map((r) => (
                <option key={r} value={r}>
                  {t(`reason.${r}`)}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1">
            <Label htmlFor="pr-message">{t("tellUs")}</Label>
            <Textarea
              id="pr-message"
              name="message"
              rows={4}
              required
              minLength={10}
              maxLength={1000}
            />
            <p className="text-muted-foreground text-xs">{t("tellHint", { partner: p.partner })}</p>
          </div>
          {error ? (
            <p role="alert" className="text-kola text-sm">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2Icon className="animate-spin" /> : null} {t("sendReport")}
            </Button>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {t("cancel")}
            </Button>
          </div>
        </form>
      ) : (
        <Button variant="outline" className="w-full" onClick={() => setOpen(true)}>
          {t("report")}
        </Button>
      )}
    </div>
  );
}
