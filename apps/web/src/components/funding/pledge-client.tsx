"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Loader2Icon } from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import { Input } from "@agrilink/ui/components/input";
import { Label } from "@agrilink/ui/components/label";
import { Checkbox } from "@agrilink/ui/components/misc";
import { formatLe } from "@agrilink/validation";
import { createPledgeAction, demoCheckoutAction } from "@/app/actions/partners";
import { problem } from "@/lib/problem";

export function PledgeForm({
  slug,
  partner,
  leftLe,
}: {
  slug: string;
  partner: string;
  leftLe: string;
}) {
  const t = useTranslations("fund");
  const [f, setF] = useState({ name: "", contact: "", amountLe: "" });
  const [risk, setRisk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF({ ...f, [k]: e.target.value });
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const r = await createPledgeAction(slug, { ...f, acceptRisk: risk as true });
          if (!r.ok) return setError(problem(r));
          window.location.assign(r.data.url);
        });
      }}
    >
      <div className="space-y-1">
        <Label htmlFor="pl-amount">{t("amount")}</Label>
        <Input
          id="pl-amount"
          required
          inputMode="decimal"
          value={f.amountLe}
          onChange={set("amountLe")}
        />
        <p className="text-muted-foreground text-xs">{t("left", { amount: formatLe(leftLe) })}</p>
      </div>
      <div className="space-y-1">
        <Label htmlFor="pl-name">{t("name")}</Label>
        <Input
          id="pl-name"
          required
          minLength={2}
          autoComplete="name"
          value={f.name}
          onChange={set("name")}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="pl-contact">{t("contact")}</Label>
        <Input id="pl-contact" required minLength={5} value={f.contact} onChange={set("contact")} />
        <p className="text-muted-foreground text-xs">{t("privacy", { partner })}</p>
      </div>
      <label className="flex items-start gap-3 text-sm">
        <Checkbox className="mt-0.5" checked={risk} onCheckedChange={(c) => setRisk(c === true)} />
        {t("acceptRisk")}
      </label>
      {error ? (
        <p role="alert" className="text-kola text-sm">
          {error}
        </p>
      ) : null}
      <Button type="submit" size="lg" className="w-full" disabled={pending || !risk}>
        {pending ? <Loader2Icon className="animate-spin" /> : null} {t("continue", { partner })}
      </Button>
    </form>
  );
}

/** Demo only: stands in for the partner's own payment page. */
export function DemoCheckout({ pledgeRef }: { pledgeRef: string }) {
  const t = useTranslations("fund");
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const go = (pay: boolean) =>
    start(async () => {
      const r = await demoCheckoutAction(pledgeRef, pay);
      if (!r.ok) return setError(problem(r));
      router.push(`/fund/thanks/${pledgeRef}`);
    });
  return (
    <div className="space-y-3">
      {error ? (
        <p role="alert" className="text-kola text-sm">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <Button disabled={pending} onClick={() => go(true)}>
          {t("demoPay")}
        </Button>
        <Button disabled={pending} variant="outline" onClick={() => go(false)}>
          {t("demoCancel")}
        </Button>
      </div>
    </div>
  );
}
