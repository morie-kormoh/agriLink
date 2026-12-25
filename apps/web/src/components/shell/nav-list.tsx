"use client";

import { useEffect, useId } from "react";
import { usePathname } from "next/navigation";
import { ChevronDownIcon } from "lucide-react";
import { cn } from "@agrilink/ui/lib/utils";
import { isActivePage, NavLink } from "./nav-link";
import { reopenGroup, setGroupOpen, useSavedGroups } from "./nav-open";

export interface NavItem {
  href: string;
  label: string;
  icon: React.ReactNode;
  exact?: boolean;
}
export interface NavGroup {
  /** The first group (dashboard, analytics) has no key and no heading, and is always open. */
  key: string | null;
  label: string | null;
  items: NavItem[];
}

/** Menus up to this many pages fit on a screen and start with every group open. */
const FITS = 12;

/**
 * The menu of a portal, by feature: in the sidebar and in the menu on phones. Headings open and
 * close their group; in a long menu only the group of the current page starts open.
 */
export function NavList({ groups, onNavigate }: { groups: NavGroup[]; onNavigate?: () => void }) {
  const id = useId();
  const pathname = usePathname();
  const saved = useSavedGroups();
  const short = groups.reduce((n, g) => n + g.items.length, 0) <= FITS;
  const current = groups.find((g) => g.items.some((i) => isActivePage(pathname, i)))?.key ?? null;

  useEffect(() => {
    if (current) reopenGroup(current);
  }, [current, pathname]);

  return groups.map((g) => {
    const links = g.items.map((item) => (
      <NavLink key={item.href} {...item} onNavigate={onNavigate} />
    ));
    const { key } = g;
    if (!key) {
      return (
        <div key="top" className="mb-2 flex shrink-0 flex-col gap-1">
          {links}
        </div>
      );
    }
    const open = saved[key] ?? (short || key === current);
    return (
      <div key={key} role="group" aria-labelledby={`${id}-${key}`} className="mt-1 shrink-0">
        <button
          type="button"
          id={`${id}-${key}`}
          aria-expanded={open}
          aria-controls={`${id}-${key}-pages`}
          onClick={() => setGroupOpen(key, !open)}
          className={cn(
            "hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-3 text-left text-xs font-semibold tracking-wide uppercase transition-colors md:min-h-10",
            key === current && !open ? "text-sidebar-foreground" : "text-sidebar-foreground/70",
          )}
        >
          {g.label}
          <ChevronDownIcon
            aria-hidden
            className={cn(
              "size-4 shrink-0 transition-transform motion-reduce:transition-none",
              !open && "-rotate-90",
            )}
          />
        </button>
        <div id={`${id}-${key}-pages`} hidden={!open} className="flex flex-col gap-1">
          {links}
        </div>
      </div>
    );
  });
}
