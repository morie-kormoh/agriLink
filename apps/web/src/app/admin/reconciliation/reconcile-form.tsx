"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import Papa from "papaparse";
import { Loader2Icon } from "lucide-react";
import { Badge } from "@agrilink/ui/components/badge";
import { Button } from "@agrilink/ui/components/button";
import { Card, CardContent } from "@agrilink/ui/components/card";
import { Input } from "@agrilink/ui/components/input";
import { Label } from "@agrilink/ui/components/label";
import { NativeSelect } from "@agrilink/ui/components/native-select";
import { toast } from "@agrilink/ui/components/sonner";
import { reconcileAction } from "@/app/actions/payments";

const PROVIDERS = [
  "MOCK",
  "TENKIPAY",
  "ORANGE_MONEY",
  "AFRIMONEY",
  "QMONEY",
  "SAPS",
  "BANK",
] as const;

type Report = {
  matched: string[];
  mismatched: { providerRef: string; reason: string }[];
  missing: { providerRef: string; payment: string }[];
  unknown: { providerRef: string }[];
};

export function ReconcileForm() {
  const t = useTranslations("payments");
  const tg = useTranslations();
  const router = useRouter();
  const today = new Date().toISOString().slice(0, 10);
  const [provider, setProvider] = useState("MOCK");
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [rows, setRows] = useState<
    { providerRef: string; amountLe: string; status: string }[] | null
  >(null);
  const [report, setReport] = useState<Report | null>(null);
  const [pending, start] = useTransition();

  return (
    <Card>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 items-end gap-3 lg:grid-cols-[1.2fr_1fr_1fr_1.4fr_auto]">
          <div className="space-y-1.5 max-lg:col-span-2">
            <Label htmlFor="rprovider">{tg("common.provider")}</Label>
            <NativeSelect
              id="rprovider"
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
            >
              {PROVIDERS.map((p) => (
                <option key={p} value={p}>
                  {t(`reconProvider.${p}`)}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rfrom">{tg("common.from")}</Label>
            <Input id="rfrom" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rto">{tg("common.to")}</Label>
            <Input id="rto" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <div className="space-y-1.5 max-lg:col-span-2">
            <Label htmlFor="rfile">{t("reconFile")}</Label>
            <Input
              id="rfile"
              type="file"
              accept=".csv,text/csv"
              className="file:text-primary py-0 pl-3 file:mr-3 file:h-full file:font-semibold"
              onChange={(e) => {
                const f = e.target.files?.[0];
                setReport(null);
                if (!f) return setRows(null);
                Papa.parse<Record<string, string>>(f, {
                  header: true,
                  skipEmptyLines: "greedy",
                  transformHeader: (h) => h.trim(),
                  complete: (r) =>
                    setRows(
                      r.data
                        .map((x) => ({
                          providerRef: x.providerRef ?? x.reference ?? "",
                          amountLe: x.amountLe ?? x.amount ?? "",
                          status: x.status ?? "",
                        }))
                        .filter((x) => x.providerRef),
                    ),
                });
              }}
            />
          </div>
          <Button
            className="max-lg:col-span-2"
            disabled={!rows?.length || pending}
            onClick={() =>
              start(async () => {
                const r = await reconcileAction({
                  provider: provider as "MOCK",
                  from,
                  to,
                  rows: rows ?? [],
                });
                if (!r.ok) return void toast.error(r.error);
                setReport(r.data as unknown as Report);
                router.refresh();
              })
            }
          >
            {pending ? <Loader2Icon className="animate-spin" /> : null} {t("reconcile")}
          </Button>
        </div>
        {rows ? (
          <p className="text-muted-foreground text-sm">{t("reconRows", { n: rows.length })}</p>
        ) : null}
        {report ? (
          <div className="space-y-2 text-sm">
            <div className="flex flex-wrap gap-2">
              <Badge variant="success">
                {t("matched")}: {report.matched.length}
              </Badge>
              <Badge variant="warning">
                {t("mismatched")}: {report.mismatched.length}
              </Badge>
              <Badge variant="destructive">
                {t("missing")}: {report.missing.length}
              </Badge>
              <Badge variant="info">
                {t("unknown")}: {report.unknown.length}
              </Badge>
            </div>
            {[
              ...report.mismatched.map((m) => `${m.providerRef}: ${m.reason}`),
              ...report.missing.map((m) => `${m.providerRef} (${m.payment}): missing`),
              ...report.unknown.map((u) => `${u.providerRef}: not in SaloneFarm`),
            ].map((line) => (
              <p key={line} className="font-mono text-xs">
                {line}
              </p>
            ))}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
