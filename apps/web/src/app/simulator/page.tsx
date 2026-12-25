import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { PhoneSimulator } from "@/components/channel/phone-simulator";
import { simulatorEnabled } from "@/server/channel/simulator";
import { PERSONAS } from "@/server/demo/personas";
import { env } from "@/server/env";

export const metadata: Metadata = { title: "Phone simulator", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Demo only: a feature phone in the browser, running the real USSD menus (module 09). */
export default async function SimulatorPage() {
  if (!simulatorEnabled()) notFound();
  const t = await getTranslations("simulator");
  const people = PERSONAS.filter((p) => p.role === "FARMER" || p.role === "AGRO_DEALER");
  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      <p className="text-slate mt-1 mb-6 max-w-2xl text-sm">{t("subtitle")}</p>
      <PhoneSimulator
        code={env().USSD_CODE}
        people={people.map(({ phone, name, description }) => ({ phone, name, description }))}
      />
    </main>
  );
}
