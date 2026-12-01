import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ROLE_HOME } from "@agrilink/validation/permissions";
import { formatSlPhone } from "@agrilink/validation";
import { LanguageSwitcher } from "@/components/shell/language-switcher";
import { AccountForm, SignOutButton } from "@/components/market/account-client";
import { getMarketUser } from "@/server/market/actor";

export async function generateMetadata() {
  const t = await getTranslations("market");
  return { title: t("account") };
}

export default async function AccountPage() {
  const user = await getMarketUser();
  if (!user) redirect("/market/login?next=%2Fmarket%2Faccount");
  const t = await getTranslations("market");
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="font-display text-ink text-3xl font-bold">{t("account")}</h1>
      <section className="bg-card space-y-5 rounded-xl border p-5">
        <p className="text-slate">
          {t("signedInAs")}{" "}
          <span className="text-ink font-semibold">{formatSlPhone(user.phone)}</span>
        </p>
        <AccountForm name={user.name ?? ""} />
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-slate text-sm">{t("language")}</span>
          <LanguageSwitcher className="w-auto" />
        </div>
      </section>
      <section className="bg-card space-y-3 rounded-xl border p-5">
        <Link href="/market/orders" className="text-primary block font-semibold">
          {t("myOrders")}
        </Link>
        {user.role !== "CUSTOMER" ? (
          <Link href={ROLE_HOME[user.role]} className="text-primary block font-semibold">
            {t("myWorkspace")}
          </Link>
        ) : null}
        <SignOutButton />
      </section>
    </div>
  );
}
