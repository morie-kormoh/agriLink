import { redirect } from "next/navigation";
import { ROLE_HOME } from "@agrilink/validation/permissions";
import { getCurrentUser } from "@/server/auth/actor";

/** Where the installed app starts: the person's own portal, or sign-in. */
export async function GET() {
  const { actor } = await getCurrentUser();
  redirect(ROLE_HOME[actor.role]);
}
