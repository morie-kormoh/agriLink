import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Button } from "@agrilink/ui/components/button";
import { RichText } from "@/components/site/rich-text";
import { VisionMission } from "@/components/site/vision-mission";
import { getAbout } from "@/server/site/content";

const text = async () => (await getAbout())[(await getLocale()) === "kri" ? "kri" : "en"];

export async function generateMetadata() {
  const a = await text();
  return { title: a.title, description: a.lead };
}

export default async function AboutPage() {
  const [a, t] = await Promise.all([text(), getTranslations("site")]);
  return (
    <article className="max-w-3xl">
      <h1 className="font-display text-ink text-3xl font-bold sm:text-4xl dark:text-white">
        {a.title}
      </h1>
      <p className="text-muted-foreground mt-3 mb-8 text-xl">{a.lead}</p>
      <VisionMission vision={a.vision} mission={a.mission} className="mb-8" />
      <RichText text={a.body} />
      <div className="mt-10 flex flex-wrap gap-3">
        <Button asChild>
          <Link href="/contact">{t("message")}</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/services">{t("services")}</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/how-it-works">{t("how")}</Link>
        </Button>
      </div>
    </article>
  );
}
