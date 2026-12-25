import { getTranslations } from "next-intl/server";
import { PageHeader } from "@agrilink/ui/components/blocks";
import { AboutForm, ContactForm, FaqEditor } from "@/components/site/admin-forms";
import { requirePortal } from "@/server/auth/actor";
import { allFaqs, getAbout, getContact } from "@/server/site/content";

/** What visitors read: contact details, the About page and the FAQs, in English and Krio. */
export default async function SiteAdminPage() {
  const { actor } = await requirePortal("/admin");
  const [t, about, contact, faqs] = await Promise.all([
    getTranslations("siteAdmin"),
    getAbout(),
    getContact(),
    allFaqs(actor),
  ]);
  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
      <div className="space-y-8">
        <ContactForm value={contact} />
        <FaqEditor
          items={faqs.map((f) => ({
            id: f.id,
            category: f.category,
            questionEn: f.questionEn,
            answerEn: f.answerEn,
            questionKri: f.questionKri ?? "",
            answerKri: f.answerKri ?? "",
            sort: f.sort,
            published: f.published,
          }))}
        />
        <AboutForm value={about} />
      </div>
    </>
  );
}
