"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { LanguagesIcon } from "lucide-react";
import { LOCALES, LOCALE_LABELS } from "@agrilink/i18n";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@agrilink/ui/components/select";
import { cn } from "@agrilink/ui/lib/utils";
import { setLocaleAction } from "@/app/actions/auth";

export function LanguageSwitcher({
  className,
  short = false,
}: {
  className?: string;
  /** Only "EN" / "KRI" on phones, where the header has little room. */
  short?: boolean;
}) {
  const locale = useLocale();
  const t = useTranslations("common");
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <Select
      value={locale}
      disabled={pending}
      onValueChange={(value) =>
        startTransition(async () => {
          await setLocaleAction(value);
          router.refresh();
        })
      }
    >
      <SelectTrigger
        size="sm"
        // On a phone "EN" says enough, and the product name needs the room.
        className={cn(short && "max-sm:gap-1 max-sm:px-2.5", className)}
        aria-label={t("language")}
      >
        <LanguagesIcon className={cn("size-4", short && "max-sm:hidden")} />
        <span className={short ? "hidden sm:inline" : undefined}>
          {LOCALE_LABELS[locale as keyof typeof LOCALE_LABELS] ?? locale}
        </span>
        {short ? <span className="uppercase sm:hidden">{locale}</span> : null}
      </SelectTrigger>
      <SelectContent>
        {LOCALES.map((l) => (
          <SelectItem key={l} value={l}>
            {LOCALE_LABELS[l]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
