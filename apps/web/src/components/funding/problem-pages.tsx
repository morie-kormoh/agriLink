import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { CircleCheckIcon } from "lucide-react";
import { EmptyState, PageHeader, StatStrip, StatusBadge } from "@agrilink/ui/components/blocks";
import { Card, CardContent, CardHeader, CardTitle } from "@agrilink/ui/components/card";
import { formatLe } from "@agrilink/validation";
import type { Actor } from "@agrilink/validation/permissions";
import { ChoiceTabs } from "@/components/link-tabs";
import { Pagination } from "@/components/pagination";
import { formatDate, formatDateTime } from "@/lib/format";
import { AppError } from "@/server/errors";
import { listProblems, pledgeDetail } from "@/server/funding/problems";
import { AnswerProblem, AskCorrection, DecideCorrection, SolveProblem } from "./problem-client";
import { correctionTone, pledgeTone, problemTone } from "./tones";

type Problem = Awaited<ReturnType<typeof listProblems>>["items"][number];

function Said({ who, text, extra }: { who: string; text: string; extra?: string | null }) {
  return (
    <div>
      <p className="text-muted-foreground text-xs font-semibold">{who}</p>
      <p className="max-w-prose break-words whitespace-pre-line">{text}</p>
      {extra ? <p className="text-muted-foreground text-sm break-words">{extra}</p> : null}
    </div>
  );
}

/** One report with everything that was said, and the step the reader can take. */
async function ProblemCard({
  x,
  portal,
  actor,
  bare,
}: {
  x: Problem;
  portal: string;
  actor: Actor;
  /** On the page of the pledge itself: leave the pledge out. */
  bare?: boolean;
}) {
  const t = await getTranslations("problems");
  const p = x.pledge;
  const open = x.status !== "SOLVED";
  return (
    <article className="bg-card space-y-4 rounded-xl border p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="font-semibold">{t(`reason.${x.reason}`)}</h3>
        <StatusBadge tone={problemTone(x.status)}>{t(`status.${x.status}`)}</StatusBadge>
      </div>
      {bare ? null : (
        <p className="text-sm">
          <Link
            href={`${portal}/pledges/${p.ref}`}
            className="text-primary font-semibold hover:underline"
          >
            {p.ref}
          </Link>{" "}
          · {p.campaign.title}
          <span className="text-muted-foreground block">
            {t("facts", {
              amount: formatLe(p.amountLe.toFixed(2)),
              back: formatLe(p.repaidLe.toFixed(2)),
            })}
          </span>
        </p>
      )}
      <Said
        who={`${p.backerName} · ${p.backerContact} · ${formatDateTime(x.createdAt)}`}
        text={x.message}
      />
      {x.answer ? (
        <Said
          who={`${p.campaign.partnerOrg.name} · ${formatDateTime(x.answeredAt)}`}
          text={x.answer}
          extra={x.answerReference ? t("proofIs", { ref: x.answerReference }) : null}
        />
      ) : null}
      {x.resolution ? (
        <Said who={`SaloneFarm · ${formatDateTime(x.solvedAt)}`} text={x.resolution} />
      ) : null}
      {open && actor.role === "FUNDING_PARTNER" ? (
        <AnswerProblem id={x.id} answer={x.answer} reference={x.answerReference} />
      ) : null}
      {open && actor.role === "SUPER_ADMIN" ? <SolveProblem id={x.id} /> : null}
    </article>
  );
}

export async function ProblemsPage({
  actor,
  portal,
  search,
}: {
  actor: Actor;
  portal: string;
  search: { status?: string; page?: string };
}) {
  const t = await getTranslations("problems");
  const r = await listProblems(actor, { status: search.status, page: Number(search.page) });
  const partner = actor.role === "FUNDING_PARTNER";
  const base = `${portal}/problems`;
  const tab = ["OPEN", "ANSWERED", "SOLVED"].includes(search.status ?? "") ? search.status! : "";
  return (
    <>
      <PageHeader title={t("title")} description={t(partner ? "leadPartner" : "leadAdmin")} />
      <StatStrip
        className="mb-5"
        items={[
          { label: t("status.OPEN"), value: r.open },
          { label: t("status.ANSWERED"), value: r.answered },
          { label: t("correctionsWaiting"), value: r.corrections.length },
        ]}
      />
      {r.corrections.length ? (
        <section className="mb-8 space-y-3">
          <h2 className="font-display text-xl font-bold">{t("correctionsWaiting")}</h2>
          {r.corrections.map((c) => {
            const p = c.payback.pledge;
            return (
              <article key={c.id} className="bg-card space-y-3 rounded-xl border p-4 sm:p-5">
                <p className="font-semibold tabular-nums">
                  {t("fromTo", {
                    from: formatLe(c.fromLe.toFixed(2)),
                    to: formatLe(c.toLe.toFixed(2)),
                  })}
                </p>
                <p className="text-sm">
                  <Link
                    href={`${portal}/pledges/${p.ref}`}
                    className="text-primary font-semibold hover:underline"
                  >
                    {p.ref}
                  </Link>{" "}
                  · {p.backerName} · {p.campaign.title}
                  {c.payback.reference ? (
                    <span className="text-muted-foreground block">
                      {t("proofIs", { ref: c.payback.reference })}
                    </span>
                  ) : null}
                </p>
                <Said
                  who={`${p.campaign.partnerOrg.name} · ${formatDateTime(c.createdAt)}`}
                  text={c.reason}
                />
                {partner ? (
                  <p className="text-muted-foreground text-sm">{t("waitsForAdmin")}</p>
                ) : (
                  <DecideCorrection id={c.id} />
                )}
              </article>
            );
          })}
        </section>
      ) : null}
      <ChoiceTabs
        className="mb-4 w-fit"
        label={t("title")}
        items={[
          { href: base, label: t("needsAction"), current: tab === "" },
          ...(["OPEN", "ANSWERED", "SOLVED"] as const).map((s) => ({
            href: `${base}?status=${s}`,
            label: t(`status.${s}`),
            current: tab === s,
          })),
        ]}
      />
      {r.items.length ? (
        <div className="space-y-3">
          {r.items.map((x) => (
            <ProblemCard key={x.id} x={x} portal={portal} actor={actor} />
          ))}
        </div>
      ) : (
        <EmptyState icon={CircleCheckIcon} title={t("none")} />
      )}
      <Pagination
        page={r.page}
        pages={r.pages}
        total={r.total}
        searchParams={search}
        basePath={base}
      />
    </>
  );
}

/** One pledge: the facts, every payback with its corrections, and the problems. */
export async function PledgeDetailPage({
  actor,
  portal,
  pledgeRef,
}: {
  actor: Actor;
  portal: string;
  pledgeRef: string;
}) {
  const [t, tc] = await Promise.all([getTranslations("problems"), getTranslations("campaigns")]);
  const p = await pledgeDetail(actor, pledgeRef).catch((e) => {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  });
  const partner = actor.role === "FUNDING_PARTNER";
  return (
    <div className="space-y-6">
      <PageHeader
        title={p.ref}
        description={`${p.backerName} · ${p.backerContact}`}
        actions={
          <StatusBadge tone={pledgeTone(p.status)}>{tc(`pledgeStatus.${p.status}`)}</StatusBadge>
        }
      />
      <StatStrip
        items={[
          { label: tc("amount"), value: formatLe(p.amountLe.toFixed(2)) },
          { label: tc("paidBack"), value: formatLe(p.repaidLe.toFixed(2)) },
          { label: tc("date"), value: formatDate(p.createdAt) },
        ]}
      />
      <p className="text-sm">
        <Link
          href={`${portal}/campaigns/${p.campaignId}`}
          className="text-primary font-semibold hover:underline"
        >
          {p.campaign.title}
        </Link>
        {p.partnerRef ? (
          <span className="text-muted-foreground block">
            {tc("paymentRef", { ref: p.partnerRef })}
          </span>
        ) : null}
      </p>
      <Card>
        <CardHeader>
          <CardTitle>{t("paybacks")}</CardTitle>
        </CardHeader>
        <CardContent>
          {p.paybacks.length ? (
            <ul className="divide-y">
              {p.paybacks.map((b) => (
                <li key={b.id} className="space-y-2 py-4 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold tabular-nums">
                        {formatLe(b.amountLe.toFixed(2))}
                      </p>
                      <p className="text-muted-foreground text-sm break-words">
                        {b.source === "EARLIER"
                          ? t("source.EARLIER")
                          : `${formatDateTime(b.createdAt)} · ${t(`source.${b.source}`)}`}
                        {b.reference ? ` · ${t("proofIs", { ref: b.reference })}` : ""}
                      </p>
                    </div>
                    {partner && !b.corrections.some((c) => c.status === "WAITING") ? (
                      <AskCorrection id={b.id} amount={formatLe(b.amountLe.toFixed(2))} />
                    ) : null}
                  </div>
                  {b.corrections.map((c) => (
                    <div key={c.id} className="bg-secondary space-y-1 rounded-lg p-3 text-sm">
                      <p className="flex flex-wrap items-center gap-2 font-semibold tabular-nums">
                        {t("fromTo", {
                          from: formatLe(c.fromLe.toFixed(2)),
                          to: formatLe(c.toLe.toFixed(2)),
                        })}
                        <StatusBadge tone={correctionTone(c.status)}>
                          {t(`correction.${c.status}`)}
                        </StatusBadge>
                      </p>
                      <p className="break-words">{c.reason}</p>
                      {c.decisionNote ? (
                        <p className="text-muted-foreground break-words">
                          SaloneFarm: {c.decisionNote}
                        </p>
                      ) : null}
                      {!partner && c.status === "WAITING" ? <DecideCorrection id={c.id} /> : null}
                    </div>
                  ))}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">{t("noPaybacks")}</p>
          )}
        </CardContent>
      </Card>
      {p.problems.length ? (
        <section className="space-y-3">
          <h2 className="font-display text-xl font-bold">{t("title")}</h2>
          {p.problems.map((x) => (
            <ProblemCard key={x.id} x={x} portal={portal} actor={actor} bare />
          ))}
        </section>
      ) : null}
    </div>
  );
}
