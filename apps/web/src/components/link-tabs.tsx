import Link from "next/link";
import { cn } from "@agrilink/ui/lib/utils";

interface Tab {
  href: string;
  label: React.ReactNode;
  current: boolean;
}

/** Pages that belong together, under one title. */
export function SectionTabs({ items, label }: { items: Tab[]; label: string }) {
  return (
    <nav aria-label={label} className="mb-5 flex gap-5 overflow-x-auto border-b">
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          aria-current={i.current ? "page" : undefined}
          className="text-muted-foreground hover:text-ink aria-[current=page]:border-primary aria-[current=page]:text-ink -mb-px inline-flex min-h-11 items-center border-b-2 border-transparent text-sm font-semibold whitespace-nowrap transition-colors"
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}

/** One choice out of a few that filters the list below. */
export function ChoiceTabs({
  items,
  label,
  className,
}: {
  items: Tab[];
  label: string;
  className?: string;
}) {
  return (
    <nav
      aria-label={label}
      className={cn(
        "bg-card flex max-w-full gap-1 overflow-x-auto rounded-xl border p-1",
        className,
      )}
    >
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          aria-current={i.current ? "page" : undefined}
          className="hover:bg-secondary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground inline-flex min-h-10 items-center rounded-lg px-3 text-sm font-semibold whitespace-nowrap transition-colors md:min-h-8"
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
