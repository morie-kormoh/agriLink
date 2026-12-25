import "server-only";
import { prisma } from "@agrilink/db";
import type { UssdRole } from "@agrilink/ussd-menu";
import type { Actor } from "@agrilink/validation/permissions";
import { listContexts } from "../auth/actor";

const MENU_ROLES: UssdRole[] = ["FARMER", "AGRO_DEALER", "AGENT"];

/** Who is calling: the network tells us the phone number, the account comes from it. */
export async function channelUser(phone: string) {
  const user = await prisma.user.findUnique({ where: { phone } });
  if (!user) return null;
  const contexts = (await listContexts(user.id)).filter((c) => c.role !== "CUSTOMER");
  const farmer = contexts.some((c) => c.role === "FARMER")
    ? await prisma.farmer.findUnique({
        where: { userId: user.id },
        include: {
          cooperative: { select: { name: true, phone: true } },
          wallets: { orderBy: { isPrimary: "desc" }, take: 1 },
        },
      })
    : null;
  return {
    user,
    farmer,
    contexts,
    roles: MENU_ROLES.filter((r) => contexts.some((c) => c.role === r)),
    actorFor(role: UssdRole): Actor | null {
      const c = contexts.find((x) => x.role === role);
      return c ? { userId: user.id, role, orgId: c.orgId, farmerId: farmer?.id ?? null } : null;
    },
  };
}
export type ChannelUser = NonNullable<Awaited<ReturnType<typeof channelUser>>>;
