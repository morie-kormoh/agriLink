"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronRightIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { type AboutText, type ContactDetails, FAQ_CATEGORIES } from "@agrilink/validation";
import { Badge } from "@agrilink/ui/components/badge";
import { Button } from "@agrilink/ui/components/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@agrilink/ui/components/card";
import { Input } from "@agrilink/ui/components/input";
import { Label } from "@agrilink/ui/components/label";
import { NativeSelect } from "@agrilink/ui/components/native-select";
import { toast } from "@agrilink/ui/components/sonner";
import { Textarea } from "@agrilink/ui/components/textarea";
import {
  deleteFaqAction,
  saveAboutAction,
  saveContactAction,
  saveFaqAction,
} from "@/app/actions/site";
import type { ActionResult } from "@/server/errors";

function useSave() {
  const t = useTranslations("siteAdmin");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const save = (work: () => Promise<ActionResult>, done?: () => void) =>
    start(async () => {
      const r = await work();
      setErrors(r.ok ? {} : (r.fieldErrors ?? {}));
      if (!r.ok) return void toast.error(r.error);
      toast.success(t("saved"));
      done?.();
      router.refresh();
    });
  return { t, pending, errors, save };
}

function TextField({
  id,
  label,
  value,
  onChange,
  error,
  rows,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string[];
  rows?: number;
}) {
  const props = {
    id,
    value,
    "aria-invalid": !!error,
    "aria-describedby": error ? `${id}-error` : undefined,
  };
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {rows ? (
        <Textarea {...props} rows={rows} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <Input {...props} onChange={(e) => onChange(e.target.value)} />
      )}
      {error ? (
        <p id={`${id}-error`} className="text-destructive text-sm">
          {error[0]}
        </p>
      ) : null}
    </div>
  );
}

export function ContactForm({ value }: { value: ContactDetails }) {
  const { t, pending, errors, save } = useSave();
  const [v, setV] = useState(value);
  const field = (k: keyof ContactDetails, rows?: number) => (
    <TextField
      id={`contact-${k}`}
      label={t(k)}
      value={v[k]}
      rows={rows}
      error={errors[k]}
      onChange={(x) => setV({ ...v, [k]: x })}
    />
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("contactTitle")}</CardTitle>
        <CardDescription>{t("contactHint")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          {field("phone")}
          {field("whatsapp")}
          {field("email")}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {field("addressEn", 2)}
          {field("addressKri", 2)}
          {field("hoursEn")}
          {field("hoursKri")}
        </div>
        <Button disabled={pending} onClick={() => save(() => saveContactAction(v))}>
          {t("saveContact")}
        </Button>
      </CardContent>
    </Card>
  );
}

export function AboutForm({ value }: { value: { en: AboutText; kri: AboutText } }) {
  const { t, pending, errors, save } = useSave();
  const [v, setV] = useState(value);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("aboutTitle")}</CardTitle>
        <CardDescription>
          {t("aboutHint")}{" "}
          <Link href="/about" className="underline">
            {t("view")}
          </Link>
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-6 lg:grid-cols-2">
          {(["en", "kri"] as const).map((l) => (
            <div key={l} className="space-y-4">
              <p className="font-semibold">{t(l)}</p>
              {(["title", "lead", "vision", "mission", "body"] as const).map((k) => (
                <TextField
                  key={k}
                  id={`about-${l}-${k}`}
                  label={t(`about_${k}`)}
                  value={v[l][k]}
                  rows={k === "title" ? undefined : k === "body" ? 14 : 3}
                  error={errors[`${l}.${k}`]}
                  onChange={(x) => setV({ ...v, [l]: { ...v[l], [k]: x } })}
                />
              ))}
            </div>
          ))}
        </div>
        <Button disabled={pending} onClick={() => save(() => saveAboutAction(v))}>
          {t("saveAbout")}
        </Button>
      </CardContent>
    </Card>
  );
}

interface Faq {
  id?: string;
  category: (typeof FAQ_CATEGORIES)[number];
  questionEn: string;
  answerEn: string;
  questionKri: string;
  answerKri: string;
  sort: number;
  published: boolean;
}

function FaqForm({ value, onDone }: { value: Faq; onDone?: () => void }) {
  const { t, pending, errors, save } = useSave();
  const cat = useTranslations("site");
  const [v, setV] = useState(value);
  const id = value.id ?? "new";
  const field = (k: "questionEn" | "answerEn" | "questionKri" | "answerKri", rows?: number) => (
    <TextField
      id={`faq-${id}-${k}`}
      label={t(k)}
      value={v[k]}
      rows={rows}
      error={errors[k]}
      onChange={(x) => setV({ ...v, [k]: x })}
    />
  );
  return (
    <div className="space-y-4 border-t p-5">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          {field("questionEn")}
          {field("answerEn", 5)}
        </div>
        <div className="space-y-4">
          {field("questionKri")}
          {field("answerKri", 5)}
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <div className="space-y-1.5">
          <Label htmlFor={`faq-${id}-category`}>{t("category")}</Label>
          <NativeSelect
            id={`faq-${id}-category`}
            value={v.category}
            onChange={(e) => setV({ ...v, category: e.target.value as Faq["category"] })}
            className="w-56"
          >
            {FAQ_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {cat(`cat.${c}`)}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="w-28 space-y-1.5">
          <Label htmlFor={`faq-${id}-sort`}>{t("sort")}</Label>
          <Input
            id={`faq-${id}-sort`}
            type="number"
            min={0}
            value={v.sort}
            onChange={(e) => setV({ ...v, sort: Number(e.target.value) })}
          />
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm font-medium md:min-h-10">
          <input
            type="checkbox"
            checked={v.published}
            onChange={(e) => setV({ ...v, published: e.target.checked })}
            className="accent-primary size-5"
          />
          {t("published")}
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button disabled={pending} onClick={() => save(() => saveFaqAction(v), onDone)}>
          {t("saveFaq")}
        </Button>
        {value.id ? (
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => {
              if (window.confirm(t("deleteConfirm"))) save(() => deleteFaqAction(value.id!));
            }}
          >
            <Trash2Icon /> {t("delete")}
          </Button>
        ) : (
          <Button variant="outline" onClick={onDone}>
            {t("cancel")}
          </Button>
        )}
      </div>
    </div>
  );
}

export function FaqEditor({ items }: { items: (Faq & { id: string })[] }) {
  const t = useTranslations("siteAdmin");
  const cat = useTranslations("site");
  const [adding, setAdding] = useState(false);
  const last = Math.max(0, ...items.map((i) => i.sort));
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("faqTitle")}</CardTitle>
        <CardDescription>
          {t("faqHint")}{" "}
          <Link href="/faqs" className="underline">
            {t("view")}
          </Link>
        </CardDescription>
        {adding ? null : (
          <CardAction>
            <Button variant="outline" onClick={() => setAdding(true)}>
              <PlusIcon /> {t("newFaq")}
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {adding ? (
          <div className="overflow-hidden rounded-xl border">
            <p className="px-5 py-3 font-semibold">{t("newFaq")}</p>
            <FaqForm
              value={{
                category: "GENERAL",
                questionEn: "",
                answerEn: "",
                questionKri: "",
                answerKri: "",
                sort: last + 1,
                published: true,
              }}
              onDone={() => setAdding(false)}
            />
          </div>
        ) : null}
        <div className="divide-y overflow-hidden rounded-xl border">
          {items.map((f) => (
            <details key={f.id} className="group">
              <summary className="hover:bg-muted/50 flex cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
                <ChevronRightIcon
                  aria-hidden
                  className="text-muted-foreground size-4 shrink-0 transition-transform group-open:rotate-90"
                />
                <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="font-semibold">{f.questionEn}</span>
                  <span className="text-muted-foreground text-sm">{cat(`cat.${f.category}`)}</span>
                  {f.published ? null : <Badge variant="outline">{t("hidden")}</Badge>}
                  {f.questionKri && f.answerKri ? null : (
                    <Badge variant="warning">{t("noKrio")}</Badge>
                  )}
                </span>
              </summary>
              <FaqForm key={JSON.stringify(f)} value={f} />
            </details>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
