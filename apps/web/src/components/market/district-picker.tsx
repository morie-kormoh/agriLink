"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { MapPinIcon } from "lucide-react";

export const DISTRICT_COOKIE = "market_district";

/** Remembers the shopper's district (cookie, no account needed) for "Near you". */
export function DistrictPicker({
  districts,
  value,
}: {
  districts: { id: string; name: string }[];
  value: string | null;
}) {
  const t = useTranslations("market");
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <label className="text-ink inline-flex items-center gap-2 text-sm font-semibold">
      <MapPinIcon className="text-teal size-5" aria-hidden />
      <span className="sr-only sm:not-sr-only">{t("yourDistrict")}</span>
      <select
        className="border-input bg-card min-h-11 rounded-lg border px-2 font-normal"
        value={value ?? ""}
        disabled={pending}
        onChange={(e) => {
          const v = e.target.value;
          document.cookie = `${DISTRICT_COOKIE}=${encodeURIComponent(v)}; path=/; max-age=${v ? 31536000 : 0}; samesite=lax`;
          start(() => router.refresh());
        }}
      >
        <option value="">{t("chooseDistrict")}</option>
        {districts.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
          </option>
        ))}
      </select>
    </label>
  );
}
