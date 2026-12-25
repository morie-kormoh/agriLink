import "server-only";
import { cookies } from "next/headers";
import { getSessionUser } from "../auth/actor";
import { type Person, guestToken, readGuestToken } from "./service";

export const SUPPORT_COOKIE = "agrilink_chat";

/** Who is writing: the signed-in person, or a visitor who wrote before from this device. */
export async function currentPerson(): Promise<Person | null> {
  const su = await getSessionUser();
  if (su) return { userId: su.user.id };
  return readGuestToken((await cookies()).get(SUPPORT_COOKIE)?.value);
}

export async function rememberGuest(threadId: string) {
  (await cookies()).set(SUPPORT_COOKIE, guestToken(threadId), {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 90,
  });
}

/** On a shared phone, the next person must not see this conversation. */
export async function forgetGuest() {
  (await cookies()).delete(SUPPORT_COOKIE);
}
