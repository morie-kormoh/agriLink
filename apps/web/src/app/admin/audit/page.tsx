import { getTranslations } from "next-intl/server";
import { ShieldAlertIcon, ShieldCheckIcon } from "lucide-react";
import { Badge } from "@agrilink/ui/components/badge";
import { PageHeader } from "@agrilink/ui/components/blocks";
import { NativeSelect } from "@agrilink/ui/components/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@agrilink/ui/components/table";
import { FilterBar, FilterField, SearchInput } from "@/components/filter-bar";
import { Pagination } from "@/components/pagination";
import { formatDateTime } from "@/lib/format";
import { listAudit } from "@/server/admin/service";
import { verifyAuditChain } from "@/server/audit";
import { requirePortal } from "@/server/auth/actor";

/** Minimal audit viewer (full viewer with diffs comes with module 13). */
export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ entity?: string; entityId?: string; action?: string; page?: string }>;
}) {
  const { actor } = await requirePortal("/admin");
  const t = await getTranslations();
  const sp = await searchParams;
  const [{ rows, total, page, pages, entities }, chain] = await Promise.all([
    listAudit(actor, { ...sp, page: Number(sp.page) || 1 }),
    verifyAuditChain(),
  ]);

  return (
    <>
      <PageHeader
        title={t("nav.audit")}
        description={t("audit.subtitle")}
        actions={
          chain.ok ? (
            <Badge variant="success">
              <ShieldCheckIcon /> {t("audit.chainOk", { n: chain.checked })}
            </Badge>
          ) : (
            <Badge variant="destructive">
              <ShieldAlertIcon /> {t("audit.chainBroken", { id: String(chain.brokenAt) })}
            </Badge>
          )
        }
      />
      <FilterBar
        basePath="/admin/audit"
        active={!!(sp.action || sp.entity || sp.entityId)}
        submit={t("common.search")}
      >
        <FilterField id="action" label={t("audit.action")} wide className="sm:max-w-sm">
          <SearchInput
            id="action"
            name="action"
            defaultValue={sp.action ?? ""}
            placeholder={t("audit.actionHint")}
          />
        </FilterField>
        <FilterField id="entity" label={t("audit.entity")} className="col-span-2 sm:w-52">
          <NativeSelect id="entity" name="entity" defaultValue={sp.entity ?? ""}>
            <option value="">{t("common.all")}</option>
            {entities.map((e) => (
              <option key={e} value={e}>
                {e}
              </option>
            ))}
          </NativeSelect>
        </FilterField>
      </FilterBar>
      <div className="bg-card overflow-hidden rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("common.time")}</TableHead>
              <TableHead>{t("audit.action")}</TableHead>
              <TableHead>{t("audit.entity")}</TableHead>
              <TableHead>{t("audit.actor")}</TableHead>
              <TableHead>{t("common.details")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id} className="align-top">
                <TableCell className="text-xs">{formatDateTime(r.createdAt)}</TableCell>
                <TableCell>
                  <Badge variant="outline">{r.action}</Badge>
                </TableCell>
                <TableCell className="font-mono text-xs">
                  {r.entity}:{r.entityId.slice(0, 12)}
                </TableCell>
                <TableCell className="text-xs">
                  {r.actorRole ?? "—"} {r.actorUserId ? `· ${r.actorUserId.slice(0, 8)}` : ""}
                </TableCell>
                <TableCell className="text-muted-foreground w-full max-w-0 min-w-56 font-mono text-xs">
                  {r.after ? (
                    <details>
                      <summary className="cursor-pointer truncate">
                        {JSON.stringify(r.after)}
                      </summary>
                      <pre className="bg-muted mt-2 rounded-lg p-3 break-words whitespace-pre-wrap">
                        {JSON.stringify(r.after, null, 2)}
                      </pre>
                    </details>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
            {rows.length ? null : (
              <TableRow>
                <TableCell colSpan={5} className="text-muted-foreground py-8 text-center">
                  {t("common.noResults")}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <Pagination
        page={page}
        pages={pages}
        total={total}
        searchParams={sp}
        basePath="/admin/audit"
      />
    </>
  );
}
