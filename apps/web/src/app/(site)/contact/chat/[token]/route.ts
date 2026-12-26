import { redirect } from "next/navigation";
import { rememberGuest } from "@/server/support/person";
import { readGuestToken } from "@/server/support/service";

/** The link in the SMS "SaloneFarm answered your message": opens the visitor's conversation. */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const guest = readGuestToken((await params).token);
  if (guest) await rememberGuest(guest.threadId);
  redirect("/contact#chat");
}
