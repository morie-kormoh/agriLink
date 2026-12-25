"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronDownIcon, MenuIcon } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@agrilink/ui/components/popover";

interface Category {
  slug: string;
  kind: "INPUT" | "PRODUCE";
  label: string;
  count: number;
  icon: React.ReactNode;
}

/** "All categories" (desktop): every category in two groups, with how much is on sale. */
export function CategoryMenu({ categories }: { categories: Category[] }) {
  const t = useTranslations("market");
  const [open, setOpen] = useState(false);
  const groups = [
    { title: t("produceTitle"), items: categories.filter((c) => c.kind === "PRODUCE") },
    { title: t("inputsTitle"), items: categories.filter((c) => c.kind === "INPUT") },
  ];
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className="bg-secondary text-indigo hover:bg-secondary/70 data-[state=open]:bg-indigo inline-flex h-9 shrink-0 items-center gap-2 rounded-lg px-3 text-sm font-semibold transition-colors data-[state=open]:text-white">
        <MenuIcon className="size-4" aria-hidden />
        {t("allCategories")}
        <ChevronDownIcon className="size-4" aria-hidden />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[40rem] p-5">
        <div className="grid grid-cols-[2fr_1fr] gap-6">
          {groups.map((g, i) => (
            <section key={g.title}>
              <h2 className="text-ink mb-2 px-2 text-sm font-semibold">{g.title}</h2>
              <ul className={i === 0 ? "grid grid-cols-2 gap-x-2" : ""}>
                {g.items.map((c) => (
                  <li key={c.slug}>
                    <Link
                      href={`/market/c/${c.slug}`}
                      onClick={() => setOpen(false)}
                      className="hover:bg-secondary flex min-h-11 items-center gap-3 rounded-lg px-2 text-sm"
                    >
                      <span className="text-indigo">{c.icon}</span>
                      <span className="text-ink flex-1">{c.label}</span>
                      <span className="text-slate tabular-nums">{c.count}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
