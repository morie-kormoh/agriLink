import { getTranslations } from "next-intl/server";
import { cn } from "@agrilink/ui/lib/utils";

/** The two statements side by side. An admin edits the texts in Website → About page. */
export async function VisionMission({
  vision,
  mission,
  large,
  className,
}: {
  vision: string;
  mission: string;
  large?: boolean;
  className?: string;
}) {
  const t = await getTranslations("siteVision");
  return (
    <div className={cn("grid gap-8 md:grid-cols-2 md:gap-12", className)}>
      {[
        { title: t("vision"), text: vision },
        { title: t("mission"), text: mission },
      ].map((s) => (
        <section key={s.title} className="border-gold border-t-4 pt-4">
          <h2 className={cn("font-display font-bold", large ? "text-3xl" : "text-2xl")}>
            {s.title}
          </h2>
          <p className={cn("mt-3 leading-relaxed text-pretty", large ? "text-xl" : "text-lg")}>
            {s.text}
          </p>
        </section>
      ))}
    </div>
  );
}
