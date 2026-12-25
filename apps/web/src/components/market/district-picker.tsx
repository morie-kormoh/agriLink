"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronDownIcon, Loader2Icon, MapPinIcon } from "lucide-react";
import { cn } from "@agrilink/ui/lib/utils";
import { DISTRICT_COOKIE } from "./district-cookie";

/** In the header: remembers the shopper's district (cookie, no account needed) for "Near you". */
export function DistrictPicker({
  districts,
  value,
  className,
  inline = false,
}: {
  districts: { id: string; name: string }[];
  value: string | null;
  className?: string;
  /** One line (phones) instead of a small label above the district. */
  inline?: boolean;
}) {
  const t = useTranslations("market");
  const router = useRouter();
  const [pending, start] = useTransition();
  const name = districts.find((d) => d.id === value)?.name ?? t("chooseDistrict");
  const Icon = pending ? Loader2Icon : MapPinIcon;
  return (
    // The native select covers the label, so it opens like any phone picker and stays accessible.
    <label
      className={cn(
        "relative flex min-h-11 cursor-pointer items-center gap-2 rounded-xl has-focus-visible:ring-3 has-focus-visible:ring-white/60",
        !inline && "px-2 hover:bg-white/10",
        className,
      )}
    >
      <Icon className={cn("text-gold size-5 shrink-0", pending && "animate-spin")} aria-hidden />
      <span className={cn("leading-tight", inline && "flex items-baseline gap-1.5 text-sm")}>
        <span className={cn("block text-white/75", !inline && "text-xs")}>{t("yourDistrict")}</span>
        <span className="flex items-center gap-1 font-semibold whitespace-nowrap" aria-hidden>
          {name}
          <ChevronDownIcon className="size-4" />
        </span>
      </span>
      <select
        className="text-ink absolute inset-0 size-full cursor-pointer opacity-0"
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
