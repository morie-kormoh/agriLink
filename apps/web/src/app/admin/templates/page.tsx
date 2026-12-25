import { getTranslations } from "next-intl/server";
import { SMS_TEMPLATES, TEMPLATE_KEYS } from "@agrilink/i18n";
import { PageHeader } from "@agrilink/ui/components/blocks";
import { TemplateEditor } from "@/components/notifications/admin-client";
import { requirePortal } from "@/server/auth/actor";
import { listTemplateEdits } from "@/server/notify/service";

/** Core SMS wording in English and Krio, with a live preview and SMS count. */
export default async function TemplatesPage() {
  const { actor } = await requirePortal("/admin");
  const t = await getTranslations("notifications.tpl");
  const edits = await listTemplateEdits(actor);
  const edit = (key: string, locale: string) =>
    edits.find((e) => e.key === key && e.locale === locale)?.body ?? null;
  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
      <div className="space-y-3">
        {TEMPLATE_KEYS.map((key) => (
          <details key={key} className="bg-card rounded-xl border">
            <summary className="cursor-pointer px-5 py-4">
              <span className="font-mono text-sm font-semibold">{key}</span>
              {SMS_TEMPLATES[key].category === "REMINDER" ? (
                <span className="text-slate ml-2 text-sm">{t("reminder")}</span>
              ) : null}
              {edit(key, "en") || edit(key, "kri") ? (
                <span className="text-kola ml-2 text-sm font-semibold">{t("edited")}</span>
              ) : null}
            </summary>
            <div className="grid gap-6 border-t p-5 lg:grid-cols-2">
              <TemplateEditor templateKey={key} locale="en" edited={edit(key, "en")} />
              <TemplateEditor templateKey={key} locale="kri" edited={edit(key, "kri")} />
            </div>
          </details>
        ))}
      </div>
    </>
  );
}
