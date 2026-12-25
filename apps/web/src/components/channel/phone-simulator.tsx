"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { DeleteIcon, PhoneIcon, PhoneOffIcon, SendIcon } from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import { Input } from "@agrilink/ui/components/input";
import { Label } from "@agrilink/ui/components/label";
import { toast } from "@agrilink/ui/components/sonner";
import { normalizeSlPhone } from "@agrilink/validation";

interface Sms {
  body: string;
  at: string;
}
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];
const OTHER = "other";

/** A simple phone: dial the USSD code, answer the menus, read and send SMS. */
export function PhoneSimulator({
  code,
  people,
}: {
  code: string;
  people: { phone: string; name: string; description: string }[];
}) {
  const t = useTranslations("simulator");
  const [who, setWho] = useState(people[0]?.phone ?? OTHER);
  const [other, setOther] = useState("");
  const [typed, setTyped] = useState(code);
  const [screen, setScreen] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [inbox, setInbox] = useState<Sms[]>([]);
  const [sms, setSms] = useState("");
  const session = useRef({ id: "", text: "" });
  const field = useRef<HTMLInputElement>(null);
  const phone = who === OTHER ? normalizeSlPhone(other) : who;
  const phoneRef = useRef(phone);
  phoneRef.current = phone;

  const send = useCallback(async (body: Record<string, string>) => {
    const r = await fetch("/api/demo/ussd", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const j = (await r.json()) as { reply: string | null; inbox: Sms[]; error?: string };
    if (!r.ok) throw new Error(j.error);
    // The person may have picked another phone meanwhile.
    if (phoneRef.current === body.phone) setInbox(j.inbox);
    return j;
  }, []);

  const hangUp = useCallback(() => {
    setOpen(false);
    setScreen(null);
    setTyped(code);
    session.current = { id: "", text: "" };
  }, [code]);

  useEffect(() => {
    hangUp();
    setInbox([]);
    if (!phone) return;
    const load = () => void send({ type: "inbox", phone }).catch(() => {});
    load();
    const timer = setInterval(load, 10_000);
    return () => clearInterval(timer);
  }, [phone, send, hangUp]);

  async function run(body: Record<string, string>) {
    setBusy(true);
    try {
      return await send(body);
    } catch (e) {
      toast.error((e as Error).message || t("failed"));
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function press() {
    if (!phone) return void toast.error(t("badPhone"));
    if (!open) {
      if (typed.trim() !== code) return void toast.error(t("wrongCode", { code }));
      session.current = { id: crypto.randomUUID(), text: "" };
    } else {
      if (!typed.trim()) return;
      const { id, text } = session.current;
      session.current = { id, text: text ? `${text}*${typed.trim()}` : typed.trim() };
    }
    const mine = session.current;
    const r = await run({ type: "ussd", phone, sessionId: mine.id, text: mine.text });
    if (session.current !== mine) return;
    if (!r?.reply) return hangUp();
    setScreen(r.reply.slice(4));
    setOpen(r.reply.startsWith("CON"));
    setTyped(r.reply.startsWith("CON") ? "" : code);
    field.current?.focus();
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_20rem_1fr]">
      <section className="space-y-3">
        <h2 className="font-semibold">{t("whose")}</h2>
        {people.map((p) => (
          <PersonOption key={p.phone} on={who === p.phone} pick={() => setWho(p.phone)}>
            <span className="block font-semibold">{p.name}</span>
            <span className="text-slate block text-xs">{p.description}</span>
          </PersonOption>
        ))}
        <PersonOption on={who === OTHER} pick={() => setWho(OTHER)}>
          <span className="block font-semibold">{t("other")}</span>
          <span className="text-slate block text-xs">{t("otherHint")}</span>
        </PersonOption>
        {who === OTHER ? (
          <div className="space-y-1">
            <Label htmlFor="other-phone">{t("number")}</Label>
            <Input
              id="other-phone"
              inputMode="tel"
              placeholder="076 123 456"
              value={other}
              onChange={(e) => setOther(e.target.value)}
            />
          </div>
        ) : null}
      </section>

      <section
        aria-label={t("title")}
        className="mx-auto w-full max-w-80 self-start rounded-[2.5rem] bg-neutral-900 p-5 text-white shadow-xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void press();
          }}
        >
          <div className="flex h-72 flex-col rounded-xl bg-[#cfe3c0] p-3 font-mono text-sm text-neutral-900">
            <p
              aria-live="polite"
              className="min-h-0 flex-1 overflow-y-auto break-words whitespace-pre-wrap"
            >
              {busy ? t("wait") : (screen ?? t("dial", { code }))}
            </p>
            <input
              ref={field}
              aria-label={open ? t("answer") : t("number")}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              className="mt-2 w-full border-b-2 border-neutral-700 bg-transparent py-1 text-base outline-none focus:border-neutral-900"
            />
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2">
            <button
              type="submit"
              disabled={busy}
              className="flex h-11 items-center justify-center rounded-full bg-green-700 disabled:opacity-60"
            >
              {open ? <SendIcon className="size-5" /> : <PhoneIcon className="size-5" />}
              <span className="sr-only">{open ? t("send") : t("call")}</span>
            </button>
            <button
              type="button"
              onClick={() => setTyped((v) => v.slice(0, -1))}
              className="flex h-11 items-center justify-center rounded-full bg-neutral-700"
            >
              <DeleteIcon className="size-5" />
              <span className="sr-only">{t("erase")}</span>
            </button>
            <button
              type="button"
              onClick={hangUp}
              className="flex h-11 items-center justify-center rounded-full bg-red-700"
            >
              <PhoneOffIcon className="size-5" />
              <span className="sr-only">{t("hangUp")}</span>
            </button>
            {KEYS.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setTyped((v) => v + k)}
                className="h-11 rounded-lg bg-neutral-700 text-lg font-semibold hover:bg-neutral-600"
              >
                {k}
              </button>
            ))}
          </div>
        </form>
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">{t("inbox")}</h2>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!phone) return void toast.error(t("badPhone"));
            if (!sms.trim()) return;
            void run({ type: "sms", phone, text: sms.trim() }).then((r) => r && setSms(""));
          }}
        >
          <Input
            aria-label={t("smsText")}
            placeholder={t("smsHint")}
            maxLength={160}
            value={sms}
            onChange={(e) => setSms(e.target.value)}
          />
          <Button type="submit" disabled={busy}>
            <SendIcon /> {t("send")}
          </Button>
        </form>
        {inbox.length ? (
          <ul
            tabIndex={0}
            aria-label={t("inbox")}
            className="max-h-[32rem] space-y-2 overflow-y-auto overscroll-contain pr-1"
          >
            {inbox.map((m) => (
              <li key={m.at + m.body} className="bg-card rounded-xl border p-3 text-sm">
                <span className="text-slate block text-xs">
                  {new Date(m.at).toLocaleTimeString("en-GB")}
                </span>
                <span className="break-words">{m.body}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-slate text-sm">{t("noSms")}</p>
        )}
      </section>
    </div>
  );
}

function PersonOption({
  on,
  pick,
  children,
}: {
  on: boolean;
  pick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={pick}
      className={`bg-card w-full rounded-xl border p-3 text-left text-sm ${on ? "border-primary ring-primary ring-1" : ""}`}
    >
      {children}
    </button>
  );
}
