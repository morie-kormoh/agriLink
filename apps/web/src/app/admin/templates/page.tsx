import { getTranslations } from "next-intl/server";
import { ChevronRightIcon, MessageSquareTextIcon } from "lucide-react";
import { SMS_TEMPLATES, TEMPLATE_KEYS } from "@agrilink/i18n";
import { Badge } from "@agrilink/ui/components/badge";
import { EmptyState, PageHeader } from "@agrilink/ui/components/blocks";
import { FilterBar, FilterField, SearchInput } from "@/components/filter-bar";
import { TemplateEditor } from "@/components/notifications/admin-client";
import { requirePortal } from "@/server/auth/actor";
import { listTemplateEdits } from "@/server/notify/service";

/** Core SMS wording in English and Krio, with a live preview and SMS count. */
export default async function TemplatesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { actor } = await requirePortal("/admin");
  const t = await getTranslations("notifications.tpl");
  const tc = await getTranslations("common");
  const edits = await listTemplateEdits(actor);
  const edit = (key: string, locale: string) =>
    edits.find((e) => e.key === key && e.locale === locale)?.body ?? null;
  const q = (await searchParams).q?.trim() ?? "";
  const text = (key: (typeof TEMPLATE_KEYS)[number]) =>
    edit(key, "en") ?? SMS_TEMPLATES[key].body.en;
  const keys = TEMPLATE_KEYS.filter((k) =>
    `${k} ${text(k)}`.toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
      <FilterBar basePath="/admin/templates" active={!!q} submit={tc("search")}>
        <FilterField id="q" label={t("find")} wide className="sm:max-w-md">
          <SearchInput id="q" name="q" defaultValue={q} />
        </FilterField>
      </FilterBar>
      {keys.length ? null : <EmptyState icon={MessageSquareTextIcon} title={tc("noResults")} />}
      <div className="bg-card divide-y overflow-hidden rounded-xl border empty:hidden">
        {keys.map((key) => (
          <details key={key} className="group">
            <summary className="hover:bg-muted/50 flex cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
              <ChevronRightIcon
                aria-hidden
                className="text-muted-foreground size-4 shrink-0 transition-transform group-open:rotate-90"
              />
              <span className="grid min-w-0 flex-1 gap-x-4 md:grid-cols-[13rem_minmax(0,1fr)]">
                <span className="truncate font-mono text-sm font-semibold">{key}</span>
                <span className="text-muted-foreground truncate text-sm">{text(key)}</span>
              </span>
              {SMS_TEMPLATES[key].category === "REMINDER" ? (
                <Badge variant="secondary" title={t("reminder")}>
                  {t("reminderShort")}
                </Badge>
              ) : null}
              {edit(key, "en") || edit(key, "kri") ? (
                <Badge variant="warning">{t("edited")}</Badge>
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
