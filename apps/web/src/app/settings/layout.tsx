import { AppShell } from "@/components/shell/app-shell";
import { navFor } from "@/components/shell/nav";
import { getCurrentUser } from "@/server/auth/actor";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const current = await getCurrentUser();
  const { title, groups } = await navFor(current.actor.role);
  return (
    <AppShell current={current} groups={groups} title={title}>
      <div className="mx-auto max-w-3xl">{children}</div>
    </AppShell>
  );
}
