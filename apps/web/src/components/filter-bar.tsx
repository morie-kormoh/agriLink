import Link from "next/link";
import { useTranslations } from "next-intl";
import { SearchIcon, XIcon } from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import { Input } from "@agrilink/ui/components/input";
import { cn } from "@agrilink/ui/lib/utils";
import { LiveFilterForm } from "./live-filter-form";

/** The white strip above a list. Fields sit side by side; on phones, two in a row. */
export const FILTER_STRIP =
  "bg-card mb-4 grid grid-cols-2 items-end gap-3 rounded-xl border p-3 sm:flex sm:flex-wrap sm:p-4";

/**
 * Filters of a list as a plain GET form: the answers live in the address, so a filtered list can be
 * shared and works without JavaScript.
 */
export function FilterBar({
  children,
  basePath,
  active,
  submit,
  live,
}: {
  children: React.ReactNode;
  basePath: string;
  /** Is anything filtered now? Shows the way back to the full list. */
  active: boolean;
  submit?: string;
  /** Show the new list as soon as something is chosen, without pressing the button. */
  live?: boolean;
}) {
  const t = useTranslations("common");
  const body = (
    <>
      {children}
      <div className="col-span-2 flex gap-2">
        <Button type="submit" className="max-sm:flex-1">
          {submit ?? t("applyFilters")}
        </Button>
        {active ? (
          <Button asChild variant="ghost">
            <Link href={basePath}>
              <XIcon /> {t("clear")}
            </Link>
          </Button>
        ) : null}
      </div>
    </>
  );
  return live ? (
    <LiveFilterForm basePath={basePath} className={FILTER_STRIP}>
      {body}
    </LiveFilterForm>
  ) : (
    <form role="search" action={basePath} className={FILTER_STRIP}>
      {body}
    </form>
  );
}

/** One labelled field of the bar. `wide` takes the free space (the search box). */
export function FilterField({
  id,
  label,
  wide,
  children,
  className,
}: {
  id: string;
  label: React.ReactNode;
  wide?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid min-w-0 gap-1.5",
        wide ? "col-span-2 sm:min-w-56 sm:flex-1" : "sm:w-40",
        className,
      )}
    >
      <label htmlFor={id} className="text-muted-foreground text-xs font-semibold">
        {label}
      </label>
      {children}
    </div>
  );
}

export function SearchInput({ className, ...props }: React.ComponentProps<typeof Input>) {
  return (
    <span className={cn("relative block w-full", className)}>
      <SearchIcon
        aria-hidden
        className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
      />
      <Input type="search" className="pl-9" {...props} />
    </span>
  );
}
