"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Loader2Icon, SlidersHorizontalIcon } from "lucide-react";
import { cn } from "@agrilink/ui/lib/utils";

const FIELD = "border-input bg-card min-h-11 w-full rounded-lg border px-2.5";

export interface FilterValues {
  q?: string;
  district?: string;
  sellerKind?: string;
  delivery?: boolean;
  inStock?: boolean;
  minPrice?: number;
  maxPrice?: number;
  sort?: string;
}

/**
 * Sort bar, filters and the products. Choices apply at once; the plain GET form underneath still
 * works before the page's script has loaded. On phones the filters open from a button.
 */
export function Filters({
  basePath,
  values: v,
  keepCategory,
  districts,
  summary,
  chips,
  categories,
  active,
  children,
}: {
  basePath: string;
  values: FilterValues;
  keepCategory?: string;
  districts: { id: string; name: string }[];
  summary: React.ReactNode;
  chips: React.ReactNode;
  categories: React.ReactNode;
  /** How many filters are on (shown on the phone button) */
  active: number;
  children: React.ReactNode;
}) {
  const t = useTranslations("market");
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();

  const apply = () => {
    if (!form.current) return;
    const params = new URLSearchParams();
    for (const [k, value] of new FormData(form.current))
      if (typeof value === "string" && value.trim() && !(k === "sort" && value === "new"))
        params.set(k, value.trim());
    const query = params.toString();
    start(() => router.push(query ? `${basePath}?${query}` : basePath, { scroll: false }));
  };
  // Typing a price waits for Enter or the button. So do all filters in the phone panel, which
  // stays open until "Show results"; sorting always applies at once.
  const onChange = (e: React.FormEvent) => {
    const field = e.target as HTMLInputElement;
    if (field.name === "sort" || (!open && field.type !== "number")) apply();
  };

  // A new URL (a removed chip, the back button) fills the fields again, without losing focus.
  const shown = JSON.stringify(v);
  useEffect(() => {
    const now = JSON.parse(shown) as Record<string, string | number | boolean | undefined>;
    for (const el of form.current?.elements ?? []) {
      if (el instanceof HTMLSelectElement) el.value = String(now[el.name] ?? "");
      else if (!(el instanceof HTMLInputElement) || el.type === "hidden") continue;
      else if (el.type === "checkbox") el.checked = !!now[el.name];
      else if (el.type === "radio") el.checked = el.value === (now[el.name] ?? "");
      else el.value = String(now[el.name] ?? "");
    }
  }, [shown]);

  return (
    <form
      ref={form}
      action={basePath}
      onChange={onChange}
      onSubmit={(e) => {
        e.preventDefault();
        setOpen(false);
        apply();
      }}
      className="grid items-start gap-x-6 gap-y-4 lg:grid-cols-[15rem_1fr]"
    >
      {v.q ? <input type="hidden" name="q" value={v.q} /> : null}
      {keepCategory ? <input type="hidden" name="category" value={keepCategory} /> : null}

      <div className="flex flex-wrap items-center justify-between gap-3 lg:col-start-2">
        <p className="text-slate flex items-center gap-2 text-sm" aria-live="polite">
          {summary}
          {pending ? <Loader2Icon className="size-4 animate-spin" aria-hidden /> : null}
        </p>
        <div className="flex items-center gap-2 max-lg:w-full">
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls="market-filters"
            className="bg-card inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg border px-3 text-sm font-semibold lg:hidden"
          >
            <SlidersHorizontalIcon className="size-4" aria-hidden />
            {t("filters")}
            {active ? (
              <span className="bg-primary text-primary-foreground grid min-w-5 place-items-center rounded-full px-1 text-xs leading-5">
                {active}
              </span>
            ) : null}
          </button>
          <label className="flex flex-1 items-center gap-2 text-sm">
            <span className="text-slate max-lg:sr-only">{t("sort")}</span>
            <select name="sort" defaultValue={v.sort ?? "new"} className={cn(FIELD, "lg:w-auto")}>
              <option value="new">{t("sortNew")}</option>
              <option value="popular">{t("sortPopular")}</option>
              <option value="price_asc">{t("sortPriceAsc")}</option>
              <option value="price_desc">{t("sortPriceDesc")}</option>
            </select>
          </label>
        </div>
      </div>

      <div
        id="market-filters"
        role="group"
        aria-label={t("filters")}
        className={cn(
          "bg-card space-y-5 rounded-xl border p-4 text-sm lg:sticky lg:top-34 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:block lg:max-h-[calc(100dvh-9.5rem)] lg:overflow-y-auto",
          !open && "hidden",
        )}
      >
        {categories}
        <label className="block space-y-1.5">
          <span className="text-ink font-semibold">{t("district")}</span>
          <select name="district" defaultValue={v.district ?? ""} className={FIELD}>
            <option value="">{t("anyDistrict")}</option>
            {districts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <fieldset>
          <legend className="text-ink mb-1 font-semibold">{t("sellerType")}</legend>
          {(["", "COOPERATIVE", "AGRO_DEALER"] as const).map((k) => (
            <label key={k} className="flex min-h-11 items-center gap-2.5 lg:min-h-9">
              <input
                type="radio"
                name="sellerKind"
                value={k}
                defaultChecked={(v.sellerKind ?? "") === k}
                className="accent-primary size-4"
              />
              {k ? t(`kind.${k}`) : t("anySeller")}
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend className="text-ink mb-1.5 font-semibold">{t("priceLe")}</legend>
          <div className="flex items-center gap-2">
            <input
              type="number"
              name="minPrice"
              min={0}
              step="any"
              inputMode="decimal"
              defaultValue={v.minPrice ?? ""}
              placeholder={t("priceFrom")}
              aria-label={t("priceFrom")}
              className={cn(FIELD, "min-w-0")}
            />
            <span aria-hidden>–</span>
            <input
              type="number"
              name="maxPrice"
              min={0}
              step="any"
              inputMode="decimal"
              defaultValue={v.maxPrice ?? ""}
              placeholder={t("priceTo")}
              aria-label={t("priceTo")}
              className={cn(FIELD, "min-w-0")}
            />
          </div>
        </fieldset>
        <div>
          {(
            [
              ["inStock", "inStockOnly", v.inStock],
              ["delivery", v.district ? "deliveryOnly" : "deliversAny", v.delivery],
            ] as const
          ).map(([name, label, on]) => (
            <label key={name} className="flex min-h-11 items-center gap-2.5 lg:min-h-9">
              <input
                type="checkbox"
                name={name}
                value="true"
                defaultChecked={!!on}
                className="accent-primary size-5"
              />
              {t(label)}
            </label>
          ))}
        </div>
        <button className="bg-primary text-primary-foreground min-h-11 w-full rounded-xl font-semibold">
          {t("applyFilters")}
        </button>
      </div>

      <div className={cn("min-w-0 transition-opacity lg:col-start-2", pending && "opacity-60")}>
        {chips}
        {children}
      </div>
    </form>
  );
}
