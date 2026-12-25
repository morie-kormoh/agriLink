import { getTranslations } from "next-intl/server";
import { cn } from "@agrilink/ui/lib/utils";
import { SiteFooter } from "@/components/site/site-footer";
import { SITE_WIDTH, SiteHeader } from "@/components/site/site-header";

/** Public pages for people who back a co-op's inputs. No account needed. */
export default async function FundLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("fund");
  return (
    <div className="bg-background flex min-h-dvh flex-col">
      <SiteHeader />
      <main className={cn(SITE_WIDTH, "flex-1 py-8 lg:py-12")}>{children}</main>
      <SiteFooter note={t("foot")} />
    </div>
  );
}
