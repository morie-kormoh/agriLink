"use server";

import { revalidatePath } from "next/cache";
import { getSessionUser, requireActor } from "@/server/auth/actor";
import { type ActionResult, toActionError } from "@/server/errors";
import { requestMeta } from "@/server/request";
import { currentPerson, forgetGuest, rememberGuest } from "@/server/support/person";
import { type Chat, chatForAdmin, myChat } from "@/server/support/service";
import { replyToChat, sendToAdmin, setChatStatus } from "@/server/support/service";

export async function sendMessageAction(input: {
  body: string;
  name?: string;
  contact?: string;
  /** Hidden field: only bots fill it in. */
  website?: string;
}): Promise<ActionResult<Chat | null>> {
  try {
    if (input.website) return { ok: true, data: null };
    const { ip } = await requestMeta();
    const thread = await sendToAdmin(await currentPerson(), input, ip);
    if (!thread.userId) await rememberGuest(thread.id);
    const person = thread.userId ? { userId: thread.userId } : { threadId: thread.id };
    return { ok: true, data: await myChat(person) };
  } catch (e) {
    return toActionError(e);
  }
}

export async function leaveChatAction(): Promise<ActionResult> {
  if (!(await getSessionUser())) await forgetGuest();
  revalidatePath("/contact");
  return { ok: true };
}

export async function replyAction(input: {
  id: string;
  body: string;
}): Promise<ActionResult<Chat>> {
  try {
    const { actor } = await requireActor(["SUPER_ADMIN"]);
    await replyToChat(actor, input.id, input);
    revalidatePath("/admin/messages");
    return { ok: true, data: (await chatForAdmin(actor, input.id)).chat };
  } catch (e) {
    return toActionError(e);
  }
}

export async function setChatStatusAction(
  id: string,
  status: "OPEN" | "CLOSED",
): Promise<ActionResult> {
  try {
    const { actor } = await requireActor(["SUPER_ADMIN"]);
    await setChatStatus(actor, id, status === "CLOSED" ? "CLOSED" : "OPEN");
    revalidatePath("/admin/messages");
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}
