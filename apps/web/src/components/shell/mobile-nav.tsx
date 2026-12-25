"use client";

import { useState } from "react";
import { MenuIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@agrilink/ui/components/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@agrilink/ui/components/sheet";
import { type NavGroup, NavList } from "./nav-list";

export function MobileNav({ groups, title }: { groups: NavGroup[]; title: string }) {
  const t = useTranslations("common");
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="md:hidden" aria-label={t("openMenu")}>
          <MenuIcon />
        </Button>
      </SheetTrigger>
      <SheetContent
        side="left"
        className="border-sidebar-border bg-sidebar text-sidebar-foreground w-72 p-0"
      >
        <SheetHeader className="border-sidebar-border border-b">
          <SheetTitle className="text-sidebar-foreground">{title}</SheetTitle>
        </SheetHeader>
        <nav className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3">
          <NavList groups={groups} onNavigate={() => setOpen(false)} />
        </nav>
      </SheetContent>
    </Sheet>
  );
}
