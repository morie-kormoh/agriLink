"use client";

import { useEffect, useRef, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { cn } from "@agrilink/ui/lib/utils";

/**
 * A filter form that shows the new list as soon as a choice is made. Typed words wait for the
 * button or Enter. Without JavaScript it is a plain GET form.
 */
export function LiveFilterForm({
  basePath,
  className,
  children,
}: {
  basePath: string;
  className?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const router = useRouter();
  const params = useSearchParams();
  const [pending, start] = useTransition();

  // "Clear" and the back button change the address: the fields must say the same as the list.
  useEffect(() => {
    for (const el of ref.current?.elements ?? []) {
      if (!(el instanceof HTMLSelectElement || el instanceof HTMLInputElement) || !el.name)
        continue;
      el.value = params.get(el.name) ?? "";
      if (el instanceof HTMLSelectElement && el.selectedIndex < 0) el.value = "";
    }
  }, [params]);

  const go = () => {
    const q = new URLSearchParams();
    for (const [k, v] of new FormData(ref.current!))
      if (typeof v === "string" && v.trim()) q.set(k, v.trim());
    start(() => router.push(q.size ? `${basePath}?${q}` : basePath, { scroll: false }));
  };
  return (
    <form
      ref={ref}
      role="search"
      action={basePath}
      aria-busy={pending}
      className={cn(className, pending && "opacity-60")}
      onSubmit={(e) => {
        e.preventDefault();
        go();
      }}
      onChange={(e) => {
        if (e.target instanceof HTMLSelectElement) go();
      }}
    >
      {children}
    </form>
  );
}
