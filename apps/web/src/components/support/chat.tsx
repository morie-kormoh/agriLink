"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Loader2Icon, SendIcon } from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import { Input } from "@agrilink/ui/components/input";
import { Label } from "@agrilink/ui/components/label";
import { toast } from "@agrilink/ui/components/sonner";
import { Textarea } from "@agrilink/ui/components/textarea";
import { cn } from "@agrilink/ui/lib/utils";
import { leaveChatAction, replyAction, sendMessageAction } from "@/app/actions/support";
import { formatDateTime } from "@/lib/format";
import type { Chat as ChatData } from "@/server/support/service";

const EVERY_MS = 5000;
const MAX = 2000;

/**
 * One conversation, for the person (`threadId` empty) or for an admin. New messages are fetched
 * every few seconds while the page is visible: this works on every host, also without websockets.
 */
export function Chat({
  initial,
  threadId,
  guest = false,
  className,
}: {
  initial: ChatData | null;
  threadId?: string;
  /** Not signed in: ask who they are the first time, and offer to leave a shared phone clean. */
  guest?: boolean;
  className?: string;
}) {
  const t = useTranslations("support");
  const [chat, setChat] = useState(initial);
  const [body, setBody] = useState("");
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [sending, start] = useTransition();
  const list = useRef<HTMLOListElement>(null);
  const changes = useRef(0); // an answer that left before we sent something must not undo it
  const admin = !!threadId;
  const started = !!chat;
  const newest = chat?.messages.at(-1)?.id;

  useEffect(() => {
    if (!started) return;
    const load = async () => {
      if (document.visibilityState !== "visible") return;
      const before = changes.current;
      try {
        const r = await fetch(`/api/support${threadId ? `?thread=${threadId}` : ""}`, {
          cache: "no-store",
        });
        if (!r.ok) return;
        const next = (await r.json()) as ChatData | null;
        if (next && before === changes.current) setChat(next);
      } catch {
        /* offline: keep what we have */
      }
    };
    const id = setInterval(load, EVERY_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", load);
    };
  }, [threadId, started]);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [newest]);

  const send = (form: HTMLFormElement) => {
    if (sending || !body.trim()) return;
    const field = (name: string) => String(new FormData(form).get(name) ?? "");
    const extra = {
      name: field("name"),
      contact: field("contact"),
      website: field("website"),
    };
    start(async () => {
      changes.current++;
      try {
        const r = threadId
          ? await replyAction({ id: threadId, body })
          : await sendMessageAction({ body, ...extra });
        if (!r.ok) {
          setErrors(r.fieldErrors ?? {});
          toast.error(r.error);
          return;
        }
        setErrors({});
        setBody("");
        if (r.data) setChat(r.data);
      } catch {
        toast.error(t("offline"));
      } finally {
        changes.current++;
      }
    });
  };

  return (
    <div className={cn("bg-card flex flex-col overflow-hidden rounded-xl border", className)}>
      {chat ? (
        <ol
          ref={list}
          aria-live="polite"
          aria-label={t("conversation")}
          tabIndex={0}
          className="max-h-[55vh] min-h-48 flex-1 space-y-3 overflow-y-auto p-4"
        >
          {chat.messages.map((m) => {
            const mine = m.fromAdmin === admin;
            return (
              <li key={m.id} className={cn("flex flex-col", mine ? "items-end" : "items-start")}>
                <p
                  className={cn(
                    "max-w-[85%] rounded-2xl px-4 py-2.5 break-words whitespace-pre-wrap",
                    mine
                      ? "bg-primary text-primary-foreground rounded-br-sm"
                      : "bg-muted rounded-bl-sm",
                  )}
                >
                  {m.body}
                </p>
                <p className="text-muted-foreground mt-1 px-1 text-xs">
                  {m.fromAdmin ? (m.author ?? "SaloneFarm") : admin ? t("person") : t("you")} ·{" "}
                  <time dateTime={m.at}>{formatDateTime(m.at)}</time>
                </p>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="text-muted-foreground p-4">{guest ? t("startGuest") : t("start")}</p>
      )}
      {chat?.status === "CLOSED" ? (
        <p className="bg-muted border-t px-4 py-2 text-sm">
          {admin ? t("closedAdmin") : t("closed")}
        </p>
      ) : null}
      <form
        className="space-y-3 border-t p-4"
        onSubmit={(e) => {
          e.preventDefault();
          send(e.currentTarget);
        }}
      >
        {guest && !chat ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {(["name", "contact"] as const).map((f) => (
              <div key={f} className="space-y-1.5">
                <Label htmlFor={`chat-${f}`}>{t(f)}</Label>
                <Input
                  id={`chat-${f}`}
                  name={f}
                  required
                  maxLength={f === "name" ? 80 : 120}
                  autoComplete={f === "name" ? "name" : "tel"}
                  aria-invalid={!!errors[f]}
                  aria-describedby={errors[f] ? `chat-${f}-error` : undefined}
                />
                {errors[f] ? (
                  <p id={`chat-${f}-error`} className="text-destructive text-sm">
                    {errors[f][0]}
                  </p>
                ) : null}
              </div>
            ))}
            <input name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
          </div>
        ) : null}
        <Label htmlFor="chat-body" className={cn(chat && "sr-only")}>
          {t("message")}
        </Label>
        <Textarea
          id="chat-body"
          rows={chat ? 2 : 4}
          maxLength={MAX}
          value={body}
          placeholder={admin ? t("answerHere") : t("writeHere")}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey))
              e.currentTarget.form?.requestSubmit();
          }}
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-muted-foreground min-w-0 flex-1 text-sm">
            {admin ? t("adminHint") : t("noPin")}
          </p>
          <Button type="submit" disabled={sending || !body.trim()}>
            {sending ? <Loader2Icon className="animate-spin" /> : <SendIcon />} {t("send")}
          </Button>
        </div>
        {guest && chat ? (
          <button
            type="button"
            className="text-muted-foreground min-h-0 text-sm underline"
            onClick={async () => {
              if (!window.confirm(t("leaveConfirm"))) return;
              await leaveChatAction();
              setChat(null);
            }}
          >
            {t("leave")}
          </button>
        ) : null}
      </form>
    </div>
  );
}
