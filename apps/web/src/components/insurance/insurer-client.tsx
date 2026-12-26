"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CopyIcon, KeyRoundIcon, Loader2Icon, PlusIcon, SaveIcon, Trash2Icon } from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import { StatusBadge } from "@agrilink/ui/components/blocks";
import { Input } from "@agrilink/ui/components/input";
import { Label } from "@agrilink/ui/components/label";
import { Checkbox, Switch } from "@agrilink/ui/components/misc";
import { NativeSelect } from "@agrilink/ui/components/native-select";
import { toast } from "@agrilink/ui/components/sonner";
import { Textarea } from "@agrilink/ui/components/textarea";
import { formatLe } from "@agrilink/validation";
import {
  newWebhookSecretAction,
  previewReadingsAction,
  recordReadingsAction,
  saveInsuranceProductAction,
  savePartnerProfileAction,
  setInsuranceProductActiveAction,
} from "@/app/actions/partners";
import { cn } from "@agrilink/ui/lib/utils";
import { DataList } from "@/components/data-list";
import { FormSection } from "@/components/form-section";
import { problem } from "@/lib/problem";

type Named = { id: string; name: string };

function F({
  id,
  label,
  children,
}: {
  id: string;
  label: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

function Many({
  label,
  options,
  value,
  onChange,
  wide,
}: {
  label: string;
  /** Long names: two columns at most */
  wide?: boolean;
  options: Named[];
  value: string[];
  onChange: (v: string[]) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">{label}</legend>
      <div
        className={cn(
          "grid gap-x-4 gap-y-1",
          wide ? "sm:grid-cols-2" : "grid-cols-2 sm:grid-cols-3 xl:grid-cols-4",
        )}
      >
        {options.map((o) => (
          <label key={o.id} className="flex min-h-8 items-center gap-1.5 text-sm">
            <Checkbox
              checked={value.includes(o.id)}
              onCheckedChange={(c) =>
                onChange(c === true ? [...value, o.id] : value.filter((v) => v !== o.id))
              }
            />
            {o.name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

// ---------------------------------------------------------------------------
// Insurance product (SaloneFarm admin)
// ---------------------------------------------------------------------------

export interface InsuranceProductValue {
  insurerOrgId: string;
  name: string;
  description: string;
  type: "WEATHER_INDEX" | "AREA_YIELD";
  cropIds: string[];
  districtIds: string[];
  premiumPct: string;
  sumInsuredRule: "FIXED" | "LOAN_AMOUNT";
  fixedSumLe: string;
  direction: "BELOW" | "ABOVE";
  steps: { threshold: string; payoutPct: string }[];
  /** One line per step: district, threshold, payout % */
  districtSteps: string;
  enrolBy: string;
  coverFrom: string;
  coverTo: string;
  bundleWithLoanProductIds: string[];
}

export function InsuranceProductForm({
  id,
  initial,
  locked,
  insurers,
  crops,
  districts,
  loanProducts,
}: {
  id?: string;
  initial: InsuranceProductValue;
  /** Farmers agreed to these terms already */
  locked: boolean;
  insurers: Named[];
  crops: Named[];
  districts: (Named & { code: string })[];
  loanProducts: Named[];
}) {
  const t = useTranslations("insurance");
  const tc = useTranslations("common");
  const router = useRouter();
  const [f, setF] = useState(initial);
  const [pending, start] = useTransition();
  const put = <K extends keyof InsuranceProductValue>(k: K, v: InsuranceProductValue[K]) =>
    setF((x) => ({ ...x, [k]: v }));
  const text = (k: "name" | "description" | "premiumPct" | "fixedSumLe", props = {}) => (
    <Input id={`i-${k}`} value={f[k]} onChange={(e) => put(k, e.target.value)} {...props} />
  );
  const date = (k: "enrolBy" | "coverFrom" | "coverTo") => (
    <Input
      id={`i-${k}`}
      type="date"
      required
      value={f[k]}
      onChange={(e) => put(k, e.target.value)}
    />
  );
  const unit = f.type === "WEATHER_INDEX" ? "mm" : "kg/acre";

  function byDistrict() {
    const out: Record<string, { threshold: string; payoutPct: string }[]> = {};
    for (const line of f.districtSteps.split(/\n/).filter((l) => l.trim())) {
      const [d = "", threshold = "", payoutPct = ""] = line.split(",").map((c) => c.trim());
      const found = districts.find((x) =>
        [x.id, x.code.toLowerCase(), x.name.toLowerCase()].includes(d.toLowerCase()),
      );
      if (!found || !threshold || !payoutPct) return line;
      (out[found.id] ??= []).push({ threshold, payoutPct });
    }
    return out;
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const own = byDistrict();
        if (typeof own === "string") return void toast.error(t("badDistrictLine", { line: own }));
        start(async () => {
          const r = await saveInsuranceProductAction(
            {
              insurerOrgId: f.insurerOrgId,
              name: f.name,
              description: f.description,
              type: f.type,
              cropIds: f.cropIds,
              districtIds: f.districtIds,
              premiumPct: f.premiumPct,
              sumInsuredRule: f.sumInsuredRule,
              fixedSumLe: f.sumInsuredRule === "FIXED" ? f.fixedSumLe : null,
              triggerSpec: {
                metric: f.type === "WEATHER_INDEX" ? "RAINFALL_MM" : "YIELD_KG_PER_ACRE",
                direction: f.direction,
                tiers: f.steps,
                ...(Object.keys(own).length ? { byDistrict: own } : {}),
              },
              enrolBy: f.enrolBy,
              coverFrom: f.coverFrom,
              coverTo: f.coverTo,
              bundleWithLoanProductIds: f.bundleWithLoanProductIds,
            },
            id,
          );
          if (!r.ok) return void toast.error(problem(r));
          toast.success(t("saved"));
          router.push(`/admin/insurance/${r.data.id}`);
          router.refresh();
        });
      }}
    >
      <fieldset disabled={locked || pending}>
        <FormSection title={t("s_product")} hint={t("s_productHint")}>
          <div className="grid gap-4 sm:grid-cols-2">
            <F id="i-insurer" label={t("insurer")}>
              <NativeSelect
                id="i-insurer"
                required
                value={f.insurerOrgId}
                onChange={(e) => put("insurerOrgId", e.target.value)}
              >
                <option value="">{t("choose")}</option>
                {insurers.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </NativeSelect>
            </F>
            <F id="i-type" label={t("type")}>
              <NativeSelect
                id="i-type"
                value={f.type}
                onChange={(e) => put("type", e.target.value as InsuranceProductValue["type"])}
              >
                <option value="WEATHER_INDEX">{t("types.WEATHER_INDEX")}</option>
                <option value="AREA_YIELD">{t("types.AREA_YIELD")}</option>
              </NativeSelect>
            </F>
            <div className="sm:col-span-2">
              <F id="i-name" label={t("productName")}>
                {text("name", { required: true, maxLength: 60 })}
              </F>
            </div>
          </div>
        </FormSection>
        <FormSection title={t("s_price")} hint={t("s_priceHint")}>
          <div className="grid gap-4 sm:grid-cols-3">
            <F id="i-rule" label={t("sumRule")}>
              <NativeSelect
                id="i-rule"
                value={f.sumInsuredRule}
                onChange={(e) =>
                  put("sumInsuredRule", e.target.value as InsuranceProductValue["sumInsuredRule"])
                }
              >
                <option value="FIXED">{t("rules.FIXED")}</option>
                <option value="LOAN_AMOUNT">{t("rules.LOAN_AMOUNT")}</option>
              </NativeSelect>
            </F>
            {f.sumInsuredRule === "FIXED" ? (
              <F id="i-fixedSumLe" label={t("fixedSum")}>
                {text("fixedSumLe", { required: true, inputMode: "decimal" })}
              </F>
            ) : null}
            <F id="i-premiumPct" label={t("premiumPct")}>
              {text("premiumPct", { required: true, type: "number", step: "0.01", min: "0.01" })}
            </F>
          </div>
        </FormSection>
        <FormSection title={t("s_dates")} hint={t("monthsHint")}>
          <div className="grid gap-4 sm:grid-cols-3">
            <F id="i-enrolBy" label={t("enrolBy")}>
              {date("enrolBy")}
            </F>
            <F id="i-coverFrom" label={t("coverFrom")}>
              {date("coverFrom")}
            </F>
            <F id="i-coverTo" label={t("coverTo")}>
              {date("coverTo")}
            </F>
          </div>
        </FormSection>
        <FormSection title={t("trigger")} hint={t("s_triggerHint")}>
          <div className="sm:max-w-md">
            <F id="i-direction" label={t("direction")}>
              <NativeSelect
                id="i-direction"
                value={f.direction}
                onChange={(e) => put("direction", e.target.value as "BELOW" | "ABOVE")}
              >
                <option value="BELOW">{t("below", { unit })}</option>
                <option value="ABOVE">{t("above", { unit })}</option>
              </NativeSelect>
            </F>
          </div>
          {f.steps.map((s, i) => {
            const set = (k: "threshold" | "payoutPct", v: string) =>
              put(
                "steps",
                f.steps.map((x, j) => (j === i ? { ...x, [k]: v } : x)),
              );
            return (
              <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-end gap-3 sm:max-w-md">
                <F id={`s-${i}-t`} label={t("threshold", { unit })}>
                  <Input
                    id={`s-${i}-t`}
                    type="number"
                    step="any"
                    min="0"
                    required
                    value={s.threshold}
                    onChange={(e) => set("threshold", e.target.value)}
                  />
                </F>
                <F id={`s-${i}-p`} label={t("payoutPct")}>
                  <Input
                    id={`s-${i}-p`}
                    type="number"
                    step="any"
                    min="1"
                    max="100"
                    required
                    value={s.payoutPct}
                    onChange={(e) => set("payoutPct", e.target.value)}
                  />
                </F>
                {f.steps.length > 1 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="md:size-10"
                    aria-label={t("removeStep")}
                    onClick={() =>
                      put(
                        "steps",
                        f.steps.filter((_, j) => j !== i),
                      )
                    }
                  >
                    <Trash2Icon />
                  </Button>
                ) : null}
              </div>
            );
          })}

          {f.steps.length < 5 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => put("steps", [...f.steps, { threshold: "", payoutPct: "" }])}
            >
              <PlusIcon /> {t("addStep")}
            </Button>
          ) : null}

          <F id="i-own" label={t("districtSteps")}>
            <Textarea
              id="i-own"
              rows={3}
              placeholder={"BOM, 90, 40\nBOM, 45, 100"}
              value={f.districtSteps}
              onChange={(e) => put("districtSteps", e.target.value)}
            />
          </F>
        </FormSection>
        <FormSection title={t("s_who")} hint={t("s_whoHint")}>
          <Many
            label={t("districts")}
            options={districts}
            value={f.districtIds}
            onChange={(v) => put("districtIds", v)}
          />
          <Many
            label={t("crops")}
            options={crops}
            value={f.cropIds}
            onChange={(v) => put("cropIds", v)}
          />
          <Many
            wide
            label={t("loanProducts")}
            options={loanProducts}
            value={f.bundleWithLoanProductIds}
            onChange={(v) => put("bundleWithLoanProductIds", v)}
          />
        </FormSection>
        <FormSection title={t("notes")} hint={t("s_notesHint")}>
          <F id="i-description" label={<span className="sr-only">{t("notes")}</span>}>
            <Textarea
              id="i-description"
              rows={2}
              value={f.description}
              onChange={(e) => put("description", e.target.value)}
            />
          </F>
        </FormSection>
        {locked ? null : (
          <Button type="submit" className="mt-6 lg:ml-60" disabled={pending}>
            {pending ? <Loader2Icon className="animate-spin" /> : <SaveIcon />} {tc("save")}
          </Button>
        )}
      </fieldset>
    </form>
  );
}

export function ProductSwitch({
  id,
  active,
  label,
}: {
  id: string;
  active: boolean;
  label: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Switch
      aria-label={label}
      checked={active}
      disabled={pending}
      onCheckedChange={(on) =>
        start(async () => {
          const r = await setInsuranceProductActiveAction(id, on);
          if (!r.ok) toast.error(problem(r));
          router.refresh();
        })
      }
    />
  );
}

// ---------------------------------------------------------------------------
// Partner details and licence (SaloneFarm admin)
// ---------------------------------------------------------------------------

export function PartnerForm({
  orgId,
  type,
  webhookUrl,
  hasSecret,
  initial,
}: {
  orgId: string;
  type: "INSURER" | "CROWDFUND_PARTNER";
  webhookUrl: string;
  hasSecret: boolean;
  initial: {
    licenceNo: string;
    licenceChecked: boolean;
    fundingProvider: string;
    fundingAccount: string;
    checkoutUrl: string;
  };
}) {
  const t = useTranslations("partners");
  const tc = useTranslations("common");
  const tp = useTranslations("providers");
  const router = useRouter();
  const [f, setF] = useState(initial);
  const [secret, setSecret] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const id = (k: string) => `${orgId}-${k}`;
  return (
    <div className="space-y-4">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await savePartnerProfileAction(orgId, {
              ...f,
              fundingProvider: (f.fundingProvider || null) as "ORANGE_MONEY" | null,
            });
            if (!r.ok) return void toast.error(problem(r));
            toast.success(t("saved"));
            router.refresh();
          });
        }}
      >
        <div className={cn("grid gap-4", type === "INSURER" ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
          <F id={id("lic")} label={t("licenceNo")}>
            <Input
              id={id("lic")}
              value={f.licenceNo}
              onChange={(e) => setF({ ...f, licenceNo: e.target.value, licenceChecked: false })}
            />
          </F>
          {type === "INSURER" ? (
            <>
              <F id={id("prov")} label={t("provider")}>
                <NativeSelect
                  id={id("prov")}
                  value={f.fundingProvider}
                  onChange={(e) => setF({ ...f, fundingProvider: e.target.value })}
                >
                  <option value="">—</option>
                  {(["ORANGE_MONEY", "AFRIMONEY", "QMONEY"] as const).map((p) => (
                    <option key={p} value={p}>
                      {tp(p)}
                    </option>
                  ))}
                </NativeSelect>
              </F>
              <F id={id("acc")} label={t("account")}>
                <Input
                  id={id("acc")}
                  value={f.fundingAccount}
                  onChange={(e) => setF({ ...f, fundingAccount: e.target.value })}
                />
              </F>
            </>
          ) : (
            <F id={id("url")} label={t("checkoutUrl")}>
              <Input
                id={id("url")}
                type="url"
                placeholder="https://"
                value={f.checkoutUrl}
                onChange={(e) => setF({ ...f, checkoutUrl: e.target.value })}
              />
            </F>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={f.licenceChecked}
              onCheckedChange={(c) => setF({ ...f, licenceChecked: c === true })}
            />
            {t("licenceChecked")}
          </label>
          <Button type="submit" disabled={pending}>
            {pending ? <Loader2Icon className="animate-spin" /> : <SaveIcon />} {tc("save")}
          </Button>
        </div>
      </form>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-sm">
        <div className="min-w-0 flex-1 basis-64">
          <p className="font-semibold">{t("messages")}</p>
          <p className="text-muted-foreground font-mono text-xs break-all">{webhookUrl}</p>
        </div>
        {secret ? (
          <div className="bg-gold/20 order-last w-full space-y-2 rounded-lg p-3">
            <p>{t("secretOnce")}</p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="break-all">{secret}</code>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void navigator.clipboard?.writeText(secret)}
              >
                <CopyIcon /> {t("copy")}
              </Button>
            </div>
          </div>
        ) : null}
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => {
            if (hasSecret && !window.confirm(t("secretReplace"))) return;
            start(async () => {
              const r = await newWebhookSecretAction(orgId);
              if (!r.ok) return void toast.error(problem(r));
              setSecret(r.data);
              router.refresh();
            });
          }}
        >
          <KeyRoundIcon /> {hasSecret ? t("newSecret") : t("makeSecret")}
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Readings (insurer): type or paste, look at the result, then confirm
// ---------------------------------------------------------------------------

type Preview = Extract<Awaited<ReturnType<typeof previewReadingsAction>>, { ok: true }>["data"];

export function ReadingsForm({ products }: { products: Named[] }) {
  const t = useTranslations("insurance");
  const router = useRouter();
  const [productId, setProductId] = useState(products[0]?.id ?? "");
  const [csv, setCsv] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [pending, start] = useTransition();
  const rows = csv
    .split(/\r?\n/)
    .map((l) => l.split(/[,;\t]/).map((c) => c.trim().replace(/^"|"$/g, "")))
    .filter((c) => c[0] && !/^district$/i.test(c[0]))
    .map(([district = "", period = "", value = ""]) => ({
      productId,
      district,
      period,
      value: value === "" ? "missing" : value,
    }));
  const good = preview?.every((p) => !p.error) ?? false;
  const pays = preview?.reduce((s, p) => s + Number(p.totalLe), 0) ?? 0;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        <F id="r-product" label={t("product")}>
          <NativeSelect
            id="r-product"
            value={productId}
            onChange={(e) => {
              setProductId(e.target.value);
              setPreview(null);
            }}
          >
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </NativeSelect>
        </F>
        <F id="r-file" label={t("file")}>
          <Input
            id="r-file"
            type="file"
            accept=".csv,text/csv"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              setCsv(await file.text());
              setPreview(null);
            }}
          />
        </F>
      </div>
      <F id="r-rows" label={t("rows")}>
        <Textarea
          id="r-rows"
          rows={5}
          className="font-mono"
          placeholder={"Bombali, 2027-06, 84.5\nTonkolili, 2027-06, 131"}
          value={csv}
          onChange={(e) => {
            setCsv(e.target.value);
            setPreview(null);
          }}
        />
      </F>
      <Button
        disabled={pending || !rows.length || !productId}
        onClick={() =>
          start(async () => {
            const r = await previewReadingsAction(rows);
            if (!r.ok) return void toast.error(problem(r));
            setPreview(r.data);
          })
        }
      >
        {pending ? <Loader2Icon className="animate-spin" /> : null} {t("check")}
      </Button>
      {preview ? (
        <div className="space-y-4">
          <DataList
            empty=""
            heads={[
              [t("district")],
              [t("month")],
              [t("measured"), true],
              [t("result")],
              [t("farmers"), true],
              [t("total"), true],
            ]}
            rows={preview.map((p, i) => ({
              key: String(i),
              cells: [
                p.district,
                p.period,
                Number.isFinite(p.value) ? p.value : "—",
                p.error ? (
                  <span className="text-kola">{p.error}</span>
                ) : p.triggered ? (
                  <StatusBadge tone="warning">
                    {t("pays", { pct: Number(p.payoutPct) })}
                  </StatusBadge>
                ) : (
                  <StatusBadge>{t("noPay")}</StatusBadge>
                ),
                p.triggered ? p.policies : 0,
                formatLe(p.totalLe),
              ],
            }))}
          />
          {good ? (
            <div className="bg-gold/20 flex flex-wrap items-center justify-between gap-3 rounded-xl p-4 text-sm">
              <p className="max-w-prose">
                {pays > 0 ? t("confirmPay", { amount: formatLe(pays) }) : t("confirmNoPay")}
              </p>
              <Button
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const r = await recordReadingsAction(rows);
                    if (!r.ok) return void toast.error(problem(r));
                    toast.success(t("recorded", { n: r.data.recorded, claims: r.data.claims }));
                    setPreview(null);
                    setCsv("");
                    router.refresh();
                  })
                }
              >
                {pays > 0 ? t("saveAndPay") : t("saveReadings")}
              </Button>
            </div>
          ) : (
            <p className="text-kola text-sm">{t("fixRows")}</p>
          )}
        </div>
      ) : null}
    </div>
  );
}
