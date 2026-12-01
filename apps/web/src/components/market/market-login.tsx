"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { InfoIcon, Loader2Icon, PhoneIcon } from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import { Input } from "@agrilink/ui/components/input";
import { Label } from "@agrilink/ui/components/label";
import { Alert, AlertDescription } from "@agrilink/ui/components/misc";
import { OtpInput } from "@agrilink/ui/components/otp-input";
import { formatSlPhone, normalizeSlPhone } from "@agrilink/validation";
import { requestMarketOtpAction, verifyMarketOtpAction } from "@/app/actions/market";

/** Market sign-in: phone → SMS code. A new phone number gets an account (no separate sign-up). */
export function MarketLogin({ next, demoCode }: { next: string | null; demoCode: string | null }) {
  const t = useTranslations();
  const router = useRouter();
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [phoneInput, setPhoneInput] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  const errorText = (r: { error: string; messageKey?: string }) =>
    r.messageKey && t.has(r.messageKey) ? t(r.messageKey) : r.error;

  const send = () => {
    setError(null);
    if (!normalizeSlPhone(phoneInput)) return setError(t("validation.phone"));
    start(async () => {
      const r = await requestMarketOtpAction({ phone: phoneInput });
      if (!r.ok) return setError(errorText(r));
      setPhone(r.data.phone);
      setCode("");
      setStep("code");
      setCooldown(60);
    });
  };

  const verify = (value = code) => {
    if (value.length !== 6) return;
    setError(null);
    start(async () => {
      const r = await verifyMarketOtpAction({ phone, code: value, name, next });
      if (!r.ok) {
        setCode("");
        return setError(errorText(r));
      }
      router.replace(r.data.redirectTo);
      router.refresh();
    });
  };

  return (
    <div className="bg-card mx-auto max-w-md space-y-5 rounded-[20px] border p-6 sm:p-8">
      {step === "phone" ? (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <div className="space-y-1">
            <h1 className="font-display text-ink text-2xl font-bold">{t("market.loginTitle")}</h1>
            <p className="text-slate">{t("market.loginBody")}</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mphone">{t("auth.phoneLabel")}</Label>
            <div className="relative">
              <PhoneIcon className="text-slate pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
              <Input
                id="mphone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                autoFocus
                className="pl-9 text-lg"
                placeholder={t("auth.phonePlaceholder")}
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                aria-invalid={!!error}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mname">{t("market.nameOptional")}</Label>
            <Input
              id="mname"
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          {error ? <p className="text-destructive text-sm">{error}</p> : null}
          <Button type="submit" size="lg" className="min-h-12 w-full" disabled={pending}>
            {pending ? <Loader2Icon className="animate-spin" /> : null}
            {t("auth.sendCode")}
          </Button>
          <p className="text-slate text-xs">{t("market.loginTerms")}</p>
        </form>
      ) : (
        <div className="space-y-4">
          <div className="space-y-1">
            <h1 className="font-display text-ink text-2xl font-bold">{t("auth.codeTitle")}</h1>
            <p className="text-slate">{t("auth.codeSubtitle", { phone: formatSlPhone(phone) })}</p>
          </div>
          <OtpInput
            value={code}
            onChange={setCode}
            onComplete={verify}
            disabled={pending}
            autoFocus
            aria-label={t("auth.codeLabel")}
          />
          {error ? <p className="text-destructive text-sm">{error}</p> : null}
          <Button
            size="lg"
            className="min-h-12 w-full"
            disabled={pending || code.length !== 6}
            onClick={() => verify()}
          >
            {pending ? <Loader2Icon className="animate-spin" /> : null}
            {t("auth.verify")}
          </Button>
          <div className="flex items-center justify-between text-sm">
            <Button variant="link" className="px-0" onClick={() => setStep("phone")}>
              {t("auth.changeNumber")}
            </Button>
            <Button
              variant="link"
              className="px-0"
              disabled={cooldown > 0 || pending}
              onClick={send}
            >
              {cooldown > 0 ? t("auth.resendIn", { seconds: cooldown }) : t("auth.resend")}
            </Button>
          </div>
          {demoCode ? (
            <Alert variant="info">
              <InfoIcon />
              <AlertDescription>{t("auth.demoHint", { code: demoCode })}</AlertDescription>
            </Alert>
          ) : null}
        </div>
      )}
    </div>
  );
}
