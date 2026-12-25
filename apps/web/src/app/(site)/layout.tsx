import { cn } from "@agrilink/ui/lib/utils";
import { SiteFooter } from "@/components/site/site-footer";
import { SITE_WIDTH, SiteHeader } from "@/components/site/site-header";

/** About, FAQs and contact: open to everyone. */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-background flex min-h-dvh flex-col">
      <SiteHeader />
      <main className={cn(SITE_WIDTH, "flex-1 py-8 lg:py-12")}>{children}</main>
      <SiteFooter />
    </div>
  );
}
