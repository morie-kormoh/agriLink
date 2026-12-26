"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { MenuIcon } from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@agrilink/ui/components/sheet";
import { cn } from "@agrilink/ui/lib/utils";

interface Item {
  href: string;
  label: string;
}

const isActive = (pathname: string, href: string) =>
  pathname === href || pathname.startsWith(`${href}/`);

/** The links of the public header: a row on wide screens. */
export function SiteLinks({ items, label }: { items: Item[]; label: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="hidden items-center gap-1 lg:flex">
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          aria-current={isActive(pathname, i.href) ? "page" : undefined}
          className="aria-[current=page]:border-gold inline-flex min-h-10 items-center border-b-2 border-transparent px-3 text-sm font-semibold hover:underline"
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}

/** The same links behind a menu button on phones and tablets. */
export function SiteMenu({
  items,
  label,
  className,
}: {
  items: Item[];
  label: string;
  className?: string;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={cn("lg:hidden", className)}
          aria-label={label}
        >
          <MenuIcon />
        </Button>
      </SheetTrigger>
      <SheetContent aria-describedby={undefined}>
        <SheetHeader className="border-b">
          <SheetTitle>SaloneFarm</SheetTitle>
        </SheetHeader>
        <nav aria-label={label} className="flex flex-col gap-1 px-3">
          {items.map((i) => (
            <Link
              key={i.href}
              href={i.href}
              onClick={() => setOpen(false)}
              aria-current={isActive(pathname, i.href) ? "page" : undefined}
              className="hover:bg-secondary aria-[current=page]:bg-secondary flex min-h-12 items-center rounded-lg px-3 font-semibold"
            >
              {i.label}
            </Link>
          ))}
        </nav>
      </SheetContent>
    </Sheet>
  );
}
