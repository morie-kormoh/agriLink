"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { BellIcon } from "lucide-react";

/** Top-bar bell with the number of unread messages (checked again every minute and on focus). */
export function NotificationBell({ initial }: { initial: number }) {
  const t = useTranslations("notifications");
  // A newer count from the server (after "mark as read") replaces the polled one.
  const [state, setState] = useState({ initial, count: initial });
  if (state.initial !== initial) setState({ initial, count: initial });

  useEffect(() => {
    let stopped = false;
    const load = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await fetch("/api/v1/me/notifications", { cache: "no-store" });
        if (!r.ok || stopped) return;
        const { meta } = (await r.json()) as { meta: { unread: number } };
        setState((s) => ({ ...s, count: meta.unread }));
      } catch {
        /* offline: keep the last number */
      }
    };
    const id = setInterval(load, 60_000);
    document.addEventListener("visibilitychange", load);
    return () => {
      stopped = true;
      clearInterval(id);
      document.removeEventListener("visibilitychange", load);
    };
  }, []);

  const { count } = state;
  return (
    <Link
      href="/notifications"
      aria-label={count ? t("bellUnread", { count }) : t("bell")}
      className="hover:bg-secondary relative grid size-10 shrink-0 place-items-center rounded-lg"
    >
      <BellIcon className="size-5" aria-hidden />
      {count ? (
        <span className="bg-kola absolute top-1 right-1 min-w-4 rounded-full px-1 text-center text-[10px] leading-4 font-bold text-white">
          {count > 99 ? "99+" : count}
        </span>
      ) : null}
    </Link>
  );
}
