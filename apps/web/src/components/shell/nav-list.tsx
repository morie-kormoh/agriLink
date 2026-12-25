"use client";

import { useId } from "react";
import { NavLink } from "./nav-link";

export interface NavItem {
  href: string;
  label: string;
  icon: React.ReactNode;
  exact?: boolean;
}
export interface NavGroup {
  /** Heading; the first group (dashboard, analytics) has none. */
  label: string | null;
  items: NavItem[];
}

/** The menu of a portal, by feature: in the sidebar and in the menu on phones. */
export function NavList({ groups, onNavigate }: { groups: NavGroup[]; onNavigate?: () => void }) {
  const id = useId();
  return groups.map((g, i) => (
    <div
      key={g.label ?? "top"}
      role={g.label ? "group" : undefined}
      aria-labelledby={g.label ? `${id}-${i}` : undefined}
      className="flex shrink-0 flex-col gap-1 not-first:mt-4"
    >
      {g.label ? (
        <p
          id={`${id}-${i}`}
          className="text-sidebar-foreground/70 px-3 pb-1 text-xs font-semibold tracking-wide uppercase"
        >
          {g.label}
        </p>
      ) : null}
      {g.items.map((item) => (
        <NavLink key={item.href} {...item} onNavigate={onNavigate} />
      ))}
    </div>
  ));
}
