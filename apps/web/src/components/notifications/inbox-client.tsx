"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CheckCheckIcon } from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import { toast } from "@agrilink/ui/components/sonner";
import { cn } from "@agrilink/ui/lib/utils";
import { markReadAction } from "@/app/actions/notifications";

export function MarkAllRead() {
  const t = useTranslations("notifications");
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await markReadAction();
          if (!r.ok) toast.error(r.error);
          router.refresh();
        })
      }
    >
      <CheckCheckIcon /> {t("markAll")}
    </Button>
  );
}

/** One message; opening it marks it as read. */
export function MessageRow({
  id,
  body,
  time,
  href,
  unread,
  onOpened,
}: {
  id: string;
  body: string;
  time: string;
  href: string | null;
  unread: boolean;
  /** Called after the message was opened (the bell window closes itself and counts again). */
  onOpened?: () => void;
}) {
  const t = useTranslations("notifications");
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending || (!unread && !href)}
      onClick={() =>
        start(async () => {
          if (unread) await markReadAction(id);
          onOpened?.();
          if (href) router.push(href);
          else router.refresh();
        })
      }
      className={cn(
        "enabled:hover:bg-secondary/50 block w-full px-4 py-3 text-left",
        unread && "bg-gold/10",
      )}
    >
      <span className="text-slate flex items-center justify-between gap-2 text-xs">
        {time}
        {unread ? <span className="text-kola font-semibold">{t("unread")}</span> : null}
      </span>
      <span className={cn("text-ink mt-1 block break-words", unread && "font-semibold")}>
        {body}
      </span>
    </button>
  );
}
