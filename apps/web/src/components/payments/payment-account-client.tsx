"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2Icon, Loader2Icon, PlugZapIcon, TriangleAlertIcon } from "lucide-react";
import { Badge } from "@agrilink/ui/components/badge";
import { Button } from "@agrilink/ui/components/button";
import { Input } from "@agrilink/ui/components/input";
import { Label } from "@agrilink/ui/components/label";
import { toast } from "@agrilink/ui/components/sonner";
import {
  connectPaymentAccountAction,
  setPaymentAccountActiveAction,
  testPaymentAccountAction,
} from "@/app/actions/payments";

export interface AccountView {
  id: string;
  environment: "MOCK" | "SANDBOX" | "LIVE";
  publicKey: string;
  walletNumber: string | null;
  label: string;
  active: boolean;
  hasWebhookSecret: boolean;
  verifiedAt: string | null;
  lastError: string | null;
  webhookUrl: string;
}

export function EnvBadge({ env }: { env: AccountView["environment"] | "MOCK" }) {
  const t = useTranslations("tenkipay");
  if (env === "LIVE") return <Badge variant="success">{t("live")}</Badge>;
  if (env === "SANDBOX") return <Badge variant="warning">{t("sandbox")}</Badge>;
  return <Badge variant="muted">{t("simulated")}</Badge>;
}

/** Connect, test and switch off the organisation's TenkiPay account (module 04 §14). */
export function PaymentAccountPanel({
  accounts,
  mode,
  canManage,
}: {
  accounts: AccountView[];
  mode: "mock" | "tenkipay";
  canManage: boolean;
}) {
  const t = useTranslations("tenkipay");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState(accounts.length === 0);
  const [f, setF] = useState({ publicKey: "", secretKey: "", webhookSecret: "", walletNumber: "" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF((v) => ({ ...v, [k]: e.target.value }));

  const connect = () =>
    start(async () => {
      const r = await connectPaymentAccountAction(f);
      if (!r.ok) return void toast.error(r.error);
      toast.success(r.data.verifiedAt ? t("connectedOk") : t("connectedCheck"));
      setF({ publicKey: "", secretKey: "", webhookSecret: "", walletNumber: "" });
      setEditing(false);
      router.refresh();
    });
  const test = (id: string) =>
    start(async () => {
      const r = await testPaymentAccountAction(id);
      if (!r.ok) return void toast.error(r.error);
      if (r.data.lastError) toast.error(r.data.lastError);
      else
        toast.success(
          r.data.balanceLe ? t("balanceIs", { amount: r.data.balanceLe }) : t("testOk"),
        );
      router.refresh();
    });
  const toggle = (id: string, active: boolean) =>
    start(async () => {
      const r = await setPaymentAccountActiveAction(id, active);
      if (!r.ok) return void toast.error(r.error);
      router.refresh();
    });

  return (
    <section className="bg-card space-y-4 rounded-xl border p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold">{t("title")}</h2>
          <p className="text-muted-foreground text-sm">{t("subtitle")}</p>
        </div>
        {mode === "mock" ? <EnvBadge env="MOCK" /> : null}
      </div>
      {mode === "mock" ? (
        <p className="bg-secondary rounded-lg p-3 text-sm">{t("mockNote")}</p>
      ) : null}

      {accounts.map((a) => (
        <div key={a.id} className="space-y-2 rounded-xl border p-4">
          <div className="flex flex-wrap items-center gap-2">
            <EnvBadge env={a.environment} />
            <span className="font-semibold">{a.label}</span>
            {!a.active ? <Badge variant="muted">{t("off")}</Badge> : null}
          </div>
          <dl className="text-muted-foreground grid gap-1 text-sm sm:grid-cols-2">
            <div>
              {t("publicKey")}: <span className="text-foreground font-mono">{a.publicKey}</span>
            </div>
            <div>
              {t("wallet")}:{" "}
              <span className="text-foreground font-mono">{a.walletNumber ?? "—"}</span>
            </div>
            <div className="sm:col-span-2">
              {t("webhookUrl")}:{" "}
              <span className="text-foreground font-mono break-all">{a.webhookUrl}</span>
            </div>
          </dl>
          {a.lastError ? (
            <p className="text-kola flex items-start gap-1.5 text-sm">
              <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" /> {a.lastError}
            </p>
          ) : a.verifiedAt ? (
            <p className="text-primary flex items-center gap-1.5 text-sm">
              <CheckCircle2Icon className="size-4" /> {t("verified")}
            </p>
          ) : null}
          {!a.hasWebhookSecret ? (
            <p className="text-muted-foreground text-xs">{t("noWebhookSecret")}</p>
          ) : null}
          {canManage ? (
            <div className="flex flex-wrap gap-2 pt-1">
              <Button size="sm" variant="outline" disabled={pending} onClick={() => test(a.id)}>
                {pending ? <Loader2Icon className="animate-spin" /> : <PlugZapIcon />} {t("test")}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={pending}
                onClick={() => toggle(a.id, !a.active)}
              >
                {a.active ? t("turnOff") : t("turnOn")}
              </Button>
              <Button size="sm" variant="ghost" disabled={pending} onClick={() => setEditing(true)}>
                {t("replaceKeys")}
              </Button>
            </div>
          ) : null}
        </div>
      ))}

      {canManage && editing ? (
        <form
          className="grid gap-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            connect();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="tp-pk">{t("publicKey")}</Label>
            <Input
              id="tp-pk"
              value={f.publicKey}
              onChange={set("publicKey")}
              placeholder="pk_test_…"
              required
              autoComplete="off"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tp-sk">{t("secretKey")}</Label>
            <Input
              id="tp-sk"
              type="password"
              value={f.secretKey}
              onChange={set("secretKey")}
              placeholder="sk_test_…"
              required
              autoComplete="off"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tp-wh">{t("webhookSecret")}</Label>
            <Input
              id="tp-wh"
              type="password"
              value={f.webhookSecret}
              onChange={set("webhookSecret")}
              placeholder="whsec_…"
              autoComplete="off"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tp-wallet">{t("wallet")}</Label>
            <Input
              id="tp-wallet"
              value={f.walletNumber}
              onChange={set("walletNumber")}
              autoComplete="off"
            />
          </div>
          <p className="text-muted-foreground text-xs sm:col-span-2">{t("keysNote")}</p>
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2Icon className="animate-spin" /> : null} {t("connect")}
            </Button>
            {accounts.length ? (
              <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
                {t("cancel")}
              </Button>
            ) : null}
          </div>
        </form>
      ) : null}
    </section>
  );
}
