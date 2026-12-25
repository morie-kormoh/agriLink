import { getTranslations } from "next-intl/server";
import { prisma } from "@agrilink/db";
import { PageHeader } from "@agrilink/ui/components/blocks";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@agrilink/ui/components/table";
import { PaymentTabs } from "@/components/payments/admin-tabs";
import { formatDateTime } from "@/lib/format";
import { requirePortal } from "@/server/auth/actor";
import { ReconcileForm } from "./reconcile-form";

export default async function ReconciliationPage() {
  await requirePortal("/admin");
  const t = await getTranslations("payments");
  const tg = await getTranslations();
  const runs = await prisma.reconciliationRun.findMany({
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  return (
    <>
      <PageHeader title={t("reconTitle")} description={t("reconSubtitle")} />
      <PaymentTabs current="reconciliation" />
      <ReconcileForm />
      <h2 className="mt-8 mb-3 text-xl font-bold">{tg("common.history")}</h2>
      <div className="bg-card overflow-hidden rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{tg("common.when")}</TableHead>
              <TableHead>{tg("common.provider")}</TableHead>
              <TableHead>{tg("common.period")}</TableHead>
              <TableHead className="text-right">{t("matched")}</TableHead>
              <TableHead className="text-right">{t("mismatched")}</TableHead>
              <TableHead className="text-right">{t("missing")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {runs.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="text-xs">{formatDateTime(r.createdAt)}</TableCell>
                <TableCell>{t(`reconProvider.${r.provider}`)}</TableCell>
                <TableCell className="text-xs">
                  {r.periodFrom.toISOString().slice(0, 10)} →{" "}
                  {r.periodTo.toISOString().slice(0, 10)}
                </TableCell>
                <TableCell className="text-right">{r.matched}</TableCell>
                <TableCell className="text-right">{r.mismatched}</TableCell>
                <TableCell className="text-right">{r.missing}</TableCell>
              </TableRow>
            ))}
            {runs.length ? null : (
              <TableRow>
                <TableCell colSpan={6} className="text-muted-foreground py-8 text-center">
                  {t("reconNone")}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
