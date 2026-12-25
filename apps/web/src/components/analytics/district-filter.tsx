"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { NativeSelect } from "@agrilink/ui/components/native-select";

/** Keeps the other filters and holds the old numbers (dimmed control) until the new ones arrive. */
export function DistrictFilter({
  label,
  all,
  value,
  options,
}: {
  label: string;
  all: string;
  value: string;
  options: { code: string; name: string }[];
}) {
  const router = useRouter();
  const path = usePathname();
  const search = useSearchParams();
  const [busy, start] = useTransition();
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <NativeSelect
        value={value}
        aria-busy={busy}
        onChange={(e) => {
          const q = new URLSearchParams(search);
          if (e.target.value) q.set("district", e.target.value);
          else q.delete("district");
          start(() => router.push(`${path}?${q}`));
        }}
        className="w-48"
      >
        <option value="">{all}</option>
        {options.map((d) => (
          <option key={d.code} value={d.code}>
            {d.name}
          </option>
        ))}
      </NativeSelect>
    </label>
  );
}
