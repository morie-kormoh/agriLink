import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { InstallButton } from "@/components/pwa/install";
import { devFixedOtp, isDemoMode } from "@/server/auth/otp";
import { PERSONAS } from "@/server/demo/personas";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const t = await getTranslations("landing");
  return (
    <>
      <LoginForm
        next={next ?? null}
        showDevHint={process.env.NODE_ENV !== "production"}
        demoCode={isDemoMode() ? devFixedOtp() : null}
        personas={
          isDemoMode()
            ? PERSONAS.map(({ key, name, description }) => ({ key, name, description }))
            : null
        }
      />
      <p className="text-muted-foreground mt-6 text-center text-sm">
        <Link href="/market" className="text-primary font-semibold underline">
          {t("shopMarket")}
        </Link>
      </p>
      <InstallButton size="sm" className="mx-auto mt-4 flex" />
    </>
  );
}
