"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { BellIcon, CheckCheckIcon, Loader2Icon } from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import { Popover, PopoverContent, PopoverTrigger } from "@agrilink/ui/components/popover";
import { toast } from "@agrilink/ui/components/sonner";
import { markReadAction } from "@/app/actions/notifications";
import { formatDateTime } from "@/lib/format";
import { MessageRow } from "./inbox-client";

interface Message {
  id: string;
  body: string;
  href: string | null;
  readAt: string | null;
  createdAt: string;
}
/** The window shows the newest messages; the rest are on /notifications. */
const SHOWN = 10;

/**
 * Top-bar bell: the number of unread messages (checked again every minute and on focus) and a
 * dropdown window with the newest ones.
 */
export function NotificationBell({ initial }: { initial: number }) {
  const t = useTranslations("notifications");
  const router = useRouter();
  // A newer count from the server (after "mark as read") replaces the polled one.
  const [state, setState] = useState({ initial, count: initial });
  if (state.initial !== initial) setState({ initial, count: initial });
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Message[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/v1/me/notifications", { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      const { data, meta } = (await r.json()) as { data: Message[]; meta: { unread: number } };
      setItems(data.slice(0, SHOWN));
      setState((s) => ({ ...s, count: meta.unread }));
      setFailed(false);
    } catch {
      // Offline: keep the last number and messages.
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    const check = () => {
      if (document.visibilityState === "visible") void load();
    };
    const id = setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", check);
    };
  }, [load]);

  const { count } = state;
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) void load();
      }}
    >
      <PopoverTrigger
        aria-label={count ? t("bellUnread", { count }) : t("bell")}
        className="hover:bg-secondary data-[state=open]:bg-secondary relative grid size-10 shrink-0 place-items-center rounded-lg"
      >
        <BellIcon className="size-5" aria-hidden />
        {count ? (
          <span className="bg-kola absolute top-1 right-1 min-w-4 rounded-full px-1 text-center text-[10px] leading-4 font-bold text-white">
            {count > 99 ? "99+" : count}
          </span>
        ) : null}
      </PopoverTrigger>
      <PopoverContent
        aria-label={t("title")}
        className="flex w-96 max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden"
      >
        <div className="flex min-h-13 items-center justify-between gap-2 border-b px-4 py-2">
          <h2 className="font-semibold">{t("title")}</h2>
          {count ? (
            <Button
              variant="ghost"
              size="sm"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await markReadAction();
                  if (!r.ok) return void toast.error(r.error);
                  await load();
                  router.refresh();
                })
              }
            >
              <CheckCheckIcon /> {t("markAll")}
            </Button>
          ) : null}
        </div>
        {items?.length ? (
          <ul className="max-h-96 min-h-0 flex-1 divide-y overflow-y-auto overscroll-contain text-sm">
            {items.map((n) => (
              <li key={n.id}>
                <MessageRow
                  id={n.id}
                  body={n.body}
                  time={formatDateTime(n.createdAt)}
                  href={n.href}
                  unread={!n.readAt}
                  onOpened={() => {
                    if (n.href) setOpen(false);
                    void load();
                  }}
                />
              </li>
            ))}
          </ul>
        ) : (
          <div className="text-slate px-4 py-10 text-center text-sm" role="status">
            {items ? (
              t("empty")
            ) : failed ? (
              t("loadFailed")
            ) : (
              <Loader2Icon className="mx-auto size-5 animate-spin" aria-label={t("loading")} />
            )}
          </div>
        )}
        <Link
          href="/notifications"
          onClick={() => setOpen(false)}
          className="text-primary hover:bg-secondary/50 border-t px-4 py-3 text-center text-sm font-semibold"
        >
          {t("seeAll")}
        </Link>
      </PopoverContent>
    </Popover>
  );
}
