import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ClockIcon, MailIcon, MapPinIcon, MessageCircleIcon, PhoneIcon } from "lucide-react";
import { cn } from "@agrilink/ui/lib/utils";
import { InstallButton } from "@/components/pwa/install";
import { getContact } from "@/server/site/content";
import { SITE_WIDTH } from "./site-header";

/** The contact details an admin has filled in, in the reader's language. */
export async function ContactDetailsList({ className }: { className?: string }) {
  const [c, t, locale] = await Promise.all([getContact(), getTranslations("site"), getLocale()]);
  const digits = (v: string) => v.replace(/[^\d+]/g, "");
  const kri = locale === "kri";
  const rows = [
    { icon: PhoneIcon, label: t("phone"), text: c.phone, href: `tel:${digits(c.phone)}` },
    {
      icon: MessageCircleIcon,
      label: "WhatsApp",
      text: c.whatsapp && `WhatsApp: ${c.whatsapp}`,
      // wa.me wants the number with the country code and no plus sign
      href: `https://wa.me/${digits(c.whatsapp)
        .replace(/^0(?=\d{8}$)/, "232")
        .replace("+", "")}`,
    },
    { icon: MailIcon, label: t("email"), text: c.email, href: `mailto:${c.email}` },
    { icon: MapPinIcon, label: t("address"), text: (kri && c.addressKri) || c.addressEn },
    { icon: ClockIcon, label: t("hours"), text: (kri && c.hoursKri) || c.hoursEn },
  ].filter((r) => r.text);
  if (!rows.length) return null;
  return (
    <ul className={cn("space-y-2 text-sm", className)}>
      {rows.map((r) => (
        <li key={r.label} className="flex items-start gap-2.5">
          <r.icon className="mt-0.5 size-4 shrink-0" aria-label={r.label} />
          {r.href ? (
            <a href={r.href} className="min-w-0 break-words hover:underline">
              {r.text}
            </a>
          ) : (
            <span className="min-w-0 whitespace-pre-line">{r.text}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** One footer for all public pages and the market. `note` = the legal line of that part of the site. */
export async function SiteFooter({ note, className }: { note?: string; className?: string }) {
  const t = await getTranslations("site");
  const columns = [
    {
      title: t("aboutUs"),
      links: [
        { href: "/about", label: t("about") },
        { href: "/services", label: t("services") },
        { href: "/how-it-works", label: t("how") },
        { href: "/faqs", label: t("faqs") },
        { href: "/fund", label: t("fund") },
        { href: "/login", label: t("staffSignIn") },
      ],
    },
    {
      title: t("market"),
      links: [
        { href: "/market", label: t("shop") },
        { href: "/market/sell", label: t("sell") },
        { href: "/market/orders", label: t("orders") },
      ],
    },
  ];
  return (
    <footer className={cn("bg-indigo gara text-white", className)}>
      <div className={cn(SITE_WIDTH, "grid grid-cols-2 gap-8 py-10 lg:grid-cols-4")}>
        <div className="col-span-2 space-y-4 sm:col-span-1">
          <p className="font-display text-lg font-bold">SaloneFarm</p>
          <p className="text-sm text-white/75">{t("tagline")}</p>
          <InstallButton
            size="sm"
            className="border-white/40 bg-transparent text-white hover:bg-white/10 hover:text-white"
          />
        </div>
        {columns.map((c) => (
          <div key={c.title} className="space-y-3">
            <p className="font-display text-lg font-bold">{c.title}</p>
            <ul className="space-y-2 text-sm text-white/75">
              {c.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="hover:text-white hover:underline">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <div className="col-span-2 space-y-3 sm:col-span-1">
          <p className="font-display text-lg font-bold">{t("contact")}</p>
          <ContactDetailsList className="text-white/75" />
          <p className="text-sm">
            <Link href="/contact" className="text-white/75 hover:text-white hover:underline">
              {t("message")}
            </Link>
          </p>
        </div>
      </div>
      <div className="border-t border-white/10">
        <p className={cn(SITE_WIDTH, "py-4 text-sm text-white/70")}>{note ?? t("note")}</p>
      </div>
    </footer>
  );
}
