import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Button } from "@agrilink/ui/components/button";

export async function generateMetadata() {
  const t = await getTranslations("market");
  return { title: t("sellOnAgriLink") };
}

/** Who can sell, and how to start. */
export default async function SellPage() {
  const t = await getTranslations("market");
  const steps = [t("sellStep1"), t("sellStep2"), t("sellStep3"), t("sellStep4")];
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div className="space-y-3">
        <h1 className="font-display text-ink text-4xl font-extrabold tracking-tight">
          {t("sellTitle")}
        </h1>
        <p className="text-slate max-w-prose text-lg">{t("sellBody")}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <section className="bg-card space-y-2 rounded-xl border p-5">
          <h2 className="font-display text-ink text-xl font-semibold">{t("kind.COOPERATIVE")}</h2>
          <p className="text-slate text-sm">{t("sellCoop")}</p>
        </section>
        <section className="bg-card space-y-2 rounded-xl border p-5">
          <h2 className="font-display text-ink text-xl font-semibold">{t("kind.AGRO_DEALER")}</h2>
          <p className="text-slate text-sm">{t("sellDealer")}</p>
        </section>
      </div>
      <section className="space-y-3">
        <h2 className="font-display text-ink text-2xl font-semibold">{t("sellHow")}</h2>
        <ol className="space-y-3">
          {steps.map((s, i) => (
            <li key={i} className="flex gap-3">
              <span className="bg-indigo grid size-8 shrink-0 place-items-center rounded-full font-bold text-white">
                {i + 1}
              </span>
              <span className="text-ink pt-1">{s}</span>
            </li>
          ))}
        </ol>
      </section>
      <div className="flex flex-wrap gap-3">
        <Button size="lg" className="min-h-12" asChild>
          <Link href="/login">{t("sellerSignIn")}</Link>
        </Button>
      </div>
      <p className="text-slate text-sm">{t("sellOthers")}</p>
    </div>
  );
}
