"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Loader2Icon, LockIcon, StoreIcon } from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import { Input } from "@agrilink/ui/components/input";
import { Label } from "@agrilink/ui/components/label";
import { toast } from "@agrilink/ui/components/sonner";
import { cn } from "@agrilink/ui/lib/utils";
import { formatLe } from "@agrilink/validation";
import { placeOrdersAction } from "@/app/actions/market";
import { ProductPhoto } from "./product-card";

export interface CheckoutSeller {
  id: string;
  displayName: string;
  district: string;
  pickupAddress: string;
  subtotalLe: string;
  deliveryFeeLe: string | null;
  deliversTo: { id: string; name: string }[];
  tenkipay: boolean;
  cash: boolean;
  simulated: boolean;
  lines: {
    productId: string;
    photoCount: number;
    icon: string;
    title: string;
    qty: string;
    unit: string;
    totalLe: string;
  }[];
}

type Choice = {
  fulfilment: "PICKUP" | "DELIVERY";
  payMethod: "TENKIPAY" | "CASH_ON_PICKUP";
  deliveryDistrictId: string;
  deliveryAddress: string;
};

function Option({
  name,
  value,
  checked,
  onChange,
  title,
  hint,
  disabled,
}: {
  name: string;
  value: string;
  checked: boolean;
  onChange: () => void;
  title: string;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <label
      className={cn(
        "flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border p-3",
        checked ? "border-primary bg-primary/5" : "bg-card",
        disabled && "cursor-not-allowed opacity-50",
      )}
    >
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        className="accent-primary mt-1 size-4"
      />
      <span>
        <span className="text-ink block font-semibold">{title}</span>
        {hint ? <span className="text-slate block text-sm">{hint}</span> : null}
      </span>
    </label>
  );
}

export function CheckoutForm({
  sellers,
  defaultName,
  defaultPhone,
  canBuyForOrg,
  orgName,
  savedAddress,
}: {
  sellers: CheckoutSeller[];
  defaultName: string;
  defaultPhone: string;
  canBuyForOrg: boolean;
  orgName: string | null;
  savedAddress: { districtId: string; address: string } | null;
}) {
  const t = useTranslations("market");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [key] = useState(() => `chk-${crypto.randomUUID()}`);
  const [name, setName] = useState(defaultName);
  const [phone, setPhone] = useState(defaultPhone);
  const [buyForOrg, setBuyForOrg] = useState(false);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [choices, setChoices] = useState<Record<string, Choice>>(() =>
    Object.fromEntries(
      sellers.map((s) => [
        s.id,
        {
          fulfilment: "PICKUP",
          payMethod: s.tenkipay ? "TENKIPAY" : "CASH_ON_PICKUP",
          deliveryDistrictId:
            s.deliversTo.find((d) => d.id === savedAddress?.districtId)?.id ??
            s.deliversTo[0]?.id ??
            "",
          deliveryAddress: savedAddress?.address ?? "",
        },
      ]),
    ),
  );
  const update = (id: string, patch: Partial<Choice>) =>
    setChoices((c) => ({ ...c, [id]: { ...c[id]!, ...patch } }));

  const fees = sellers.reduce(
    (sum, s) => sum + (choices[s.id]!.fulfilment === "DELIVERY" ? Number(s.deliveryFeeLe ?? 0) : 0),
    0,
  );
  const total = sellers.reduce((sum, s) => sum + Number(s.subtotalLe), fees);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = await placeOrdersAction({
        idempotencyKey: key,
        customerName: name,
        customerPhone: phone,
        buyForOrg,
        sellers: sellers.map((s) => {
          const c = choices[s.id]!;
          return {
            sellerId: s.id,
            fulfilment: c.fulfilment,
            payMethod: c.payMethod,
            deliveryDistrictId: c.fulfilment === "DELIVERY" ? c.deliveryDistrictId : null,
            deliveryAddress: c.fulfilment === "DELIVERY" ? c.deliveryAddress : null,
          };
        }),
      });
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        toast.error(r.error);
        return;
      }
      router.push(`/market/checkout/${r.data.groupRef}`);
    });
  };

  return (
    <form onSubmit={submit} className="grid gap-8 lg:grid-cols-[1fr_20rem]" noValidate>
      <div className="space-y-6">
        <section className="bg-card space-y-4 rounded-xl border p-5" aria-labelledby="you-h">
          <h2 id="you-h" className="font-display text-ink text-xl font-semibold">
            {t("yourDetails")}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cname">{t("yourName")}</Label>
              <Input
                id="cname"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
                required
              />
              {errors.customerName ? (
                <p className="text-kola text-sm">{errors.customerName[0]}</p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cphone">{t("phoneForSms")}</Label>
              <Input
                id="cphone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                inputMode="tel"
                autoComplete="tel"
                required
              />
              {errors.customerPhone ? (
                <p className="text-kola text-sm">{errors.customerPhone[0]}</p>
              ) : null}
            </div>
          </div>
          {canBuyForOrg ? (
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="accent-primary size-5"
                checked={buyForOrg}
                onChange={(e) => setBuyForOrg(e.target.checked)}
              />
              {t("buyForOrg", { org: orgName ?? "" })}
            </label>
          ) : null}
        </section>

        {sellers.map((s, i) => {
          const c = choices[s.id]!;
          return (
            <section
              key={s.id}
              className="bg-card space-y-4 rounded-xl border p-5"
              aria-labelledby={`o-${s.id}`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2
                  id={`o-${s.id}`}
                  className="font-display text-ink flex items-center gap-2 text-xl font-semibold"
                >
                  <StoreIcon className="text-indigo size-5" aria-hidden />
                  {sellers.length > 1
                    ? t("orderNofM", { n: i + 1, m: sellers.length, shop: s.displayName })
                    : s.displayName}
                </h2>
                <span className="tabular-nums">{formatLe(s.subtotalLe)}</span>
              </div>
              <ul className="space-y-3 text-sm">
                {s.lines.map((l) => (
                  <li key={l.productId} className="flex items-center gap-3">
                    <ProductPhoto
                      id={l.productId}
                      photoCount={l.photoCount}
                      icon={l.icon}
                      title={l.title}
                      className="w-14 shrink-0 rounded-lg"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="text-ink block font-semibold">{l.title}</span>
                      <span className="text-slate">
                        {l.qty} × {l.unit}
                      </span>
                    </span>
                    <span className="text-ink tabular-nums">{formatLe(l.totalLe)}</span>
                  </li>
                ))}
              </ul>
              <fieldset className="space-y-2">
                <legend className="text-ink mb-2 font-semibold">{t("howToGet")}</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Option
                    name={`f-${s.id}`}
                    value="PICKUP"
                    checked={c.fulfilment === "PICKUP"}
                    onChange={() => update(s.id, { fulfilment: "PICKUP" })}
                    title={t("pickup")}
                    hint={`${s.pickupAddress}, ${s.district}`}
                  />
                  <Option
                    name={`f-${s.id}`}
                    value="DELIVERY"
                    checked={c.fulfilment === "DELIVERY"}
                    onChange={() => update(s.id, { fulfilment: "DELIVERY" })}
                    title={t("delivery")}
                    hint={
                      s.deliversTo.length
                        ? t("deliveryFee", { fee: formatLe(s.deliveryFeeLe ?? 0) })
                        : t("noDeliveryHere")
                    }
                    disabled={!s.deliversTo.length}
                  />
                </div>
                {c.fulfilment === "DELIVERY" ? (
                  <div className="grid gap-3 pt-2 sm:grid-cols-[12rem_1fr]">
                    <div className="space-y-1.5">
                      <Label htmlFor={`dd-${s.id}`}>{t("district")}</Label>
                      <select
                        id={`dd-${s.id}`}
                        className="border-input bg-card min-h-11 w-full rounded-lg border px-2"
                        value={c.deliveryDistrictId}
                        onChange={(e) => update(s.id, { deliveryDistrictId: e.target.value })}
                      >
                        {s.deliversTo.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`da-${s.id}`}>{t("deliveryAddress")}</Label>
                      <Input
                        id={`da-${s.id}`}
                        value={c.deliveryAddress}
                        onChange={(e) => update(s.id, { deliveryAddress: e.target.value })}
                        autoComplete="street-address"
                      />
                    </div>
                  </div>
                ) : null}
              </fieldset>
              <fieldset>
                <legend className="text-ink mb-2 font-semibold">{t("howToPay")}</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Option
                    name={`p-${s.id}`}
                    value="TENKIPAY"
                    checked={c.payMethod === "TENKIPAY"}
                    onChange={() => update(s.id, { payMethod: "TENKIPAY" })}
                    title={s.simulated ? t("payMobileSimulated") : t("payMobileMoney")}
                    hint={t("payMobileHint")}
                    disabled={!s.tenkipay}
                  />
                  <Option
                    name={`p-${s.id}`}
                    value="CASH_ON_PICKUP"
                    checked={c.payMethod === "CASH_ON_PICKUP"}
                    onChange={() => update(s.id, { payMethod: "CASH_ON_PICKUP" })}
                    title={t("payCash")}
                    hint={s.cash ? t("payCashHint") : t("noCash")}
                    disabled={!s.cash}
                  />
                </div>
              </fieldset>
            </section>
          );
        })}
      </div>
      <aside className="bg-card h-fit space-y-4 rounded-xl border p-5 lg:sticky lg:top-34">
        <h2 className="font-display text-ink text-xl font-semibold">{t("orderSummary")}</h2>
        <dl className="text-slate space-y-1.5 text-sm">
          {sellers.map((s) => (
            <div key={s.id} className="flex justify-between gap-3">
              <dt className="truncate">{s.displayName}</dt>
              <dd className="text-ink tabular-nums">{formatLe(s.subtotalLe)}</dd>
            </div>
          ))}
          {fees > 0 ? (
            <div className="flex justify-between gap-3">
              <dt>{t("deliveryFeeLabel")}</dt>
              <dd className="text-ink tabular-nums">{formatLe(fees)}</dd>
            </div>
          ) : null}
        </dl>
        <div className="flex items-baseline justify-between border-t pt-4">
          <span className="text-ink font-semibold">{t("total")}</span>
          <span className="font-display text-ink text-2xl font-bold tabular-nums">
            {formatLe(total)}
          </span>
        </div>
        <p className="text-slate text-sm">{t("holdNote")}</p>
        <Button type="submit" size="lg" className="min-h-12 w-full" disabled={pending}>
          {pending ? <Loader2Icon className="animate-spin" /> : <LockIcon />}
          {sellers.length > 1 ? t("placeOrders", { count: sellers.length }) : t("placeOrder")}
        </Button>
      </aside>
    </form>
  );
}
