import { redirect } from "next/navigation";
import { getMarketUser } from "@/server/market/actor";
import SettingsLayout from "../settings/layout";

/** Shoppers have no portal, and admins answer: each has their own page for messages. */
export default async function MessagesLayout({ children }: { children: React.ReactNode }) {
  const user = await getMarketUser();
  if (!user) redirect("/login?next=/messages");
  if (user.role === "CUSTOMER") redirect("/contact#chat");
  if (user.role === "SUPER_ADMIN") redirect("/admin/messages");
  return <SettingsLayout>{children}</SettingsLayout>;
}
