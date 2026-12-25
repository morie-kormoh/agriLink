"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Loader2Icon, RotateCcwIcon, SendIcon } from "lucide-react";
import { smsSize, toGsm } from "@agrilink/i18n/gsm";
import {
  type TemplateKey,
  SMS_TEMPLATES,
  checkTemplateBody,
  renderBody,
} from "@agrilink/i18n/templates";
import { Badge } from "@agrilink/ui/components/badge";
import { Button } from "@agrilink/ui/components/button";
import { toast } from "@agrilink/ui/components/sonner";
import { Textarea } from "@agrilink/ui/components/textarea";
import { resendNotificationAction, saveTemplateAction } from "@/app/actions/notifications";

export function ResendButton({ id }: { id: string }) {
  const t = useTranslations("notifications.log");
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await resendNotificationAction(id);
          if (!r.ok) toast.error(r.error);
          else if (r.data.sent) toast.success(t("resent"));
          else toast.error(t("resendFailed"));
          router.refresh();
        })
      }
    >
      {pending ? <Loader2Icon className="animate-spin" /> : <SendIcon />} {t("resend")}
    </Button>
  );
}

/** Edit one language of one template, with the message as a phone will show it. */
export function TemplateEditor({
  templateKey,
  locale,
  edited,
}: {
  templateKey: TemplateKey;
  locale: "en" | "kri";
  edited: string | null;
}) {
  const t = useTranslations("notifications.tpl");
  const router = useRouter();
  const tpl = SMS_TEMPLATES[templateKey];
  const original = tpl.body[locale];
  const [body, setBody] = useState(edited ?? original);
  const [pending, start] = useTransition();
  const problem = checkTemplateBody(templateKey, locale, body);
  const preview =
    problem && problem.code !== "TOO_LONG" && problem.code !== "MISSING_VALUE"
      ? null
      : toGsm(renderBody(body, locale, tpl.sample));
  const size = preview === null ? null : smsSize(preview);
  const id = `${templateKey}-${locale}`;
  const save = (value: string | null) =>
    start(async () => {
      const r = await saveTemplateAction({ key: templateKey, locale, body: value });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      if (value === null) setBody(original);
      toast.success(t("saved"));
      router.refresh();
    });
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="flex items-center gap-2 text-sm font-semibold">
        {t(locale)} {edited ? <Badge variant="outline">{t("edited")}</Badge> : null}
      </label>
      <Textarea
        id={id}
        rows={6}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        aria-invalid={!!problem}
        aria-describedby={`${id}-info`}
        className="font-mono text-xs"
      />
      <div id={`${id}-info`} className="space-y-2 text-sm">
        {problem ? (
          <p className="text-kola font-semibold">
            {t(`p_${problem.code}`, { name: "name" in problem ? problem.name : "" })}
          </p>
        ) : null}
        {preview !== null && size ? (
          <div className="bg-muted rounded-2xl rounded-tl-sm p-3">
            <p className="text-slate mb-1 text-xs">
              {t("preview")} · {t("size", { length: size.length, segments: size.segments })}
            </p>
            <p className="break-words">{preview}</p>
          </div>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={pending || !!problem || body === (edited ?? original)}
          onClick={() => save(body)}
        >
          {t("save")}
        </Button>
        {edited ? (
          <Button size="sm" variant="outline" disabled={pending} onClick={() => save(null)}>
            <RotateCcwIcon /> {t("reset")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
