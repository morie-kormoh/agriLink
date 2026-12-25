"use server";

import { revalidatePath } from "next/cache";
import { requireActor } from "@/server/auth/actor";
import { type ActionResult, toActionError } from "@/server/errors";
import { deleteFaq, saveAbout, saveContact, saveFaq } from "@/server/site/content";

type Admin = Awaited<ReturnType<typeof requireActor>>["actor"];

async function run(work: (actor: Admin) => Promise<unknown>): Promise<ActionResult> {
  try {
    const { actor } = await requireActor(["SUPER_ADMIN"]);
    await work(actor);
    revalidatePath("/", "layout"); // the footer is on every public page
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

export const saveAboutAction = async (input: Parameters<typeof saveAbout>[1]) =>
  run((a) => saveAbout(a, input));
export const saveContactAction = async (input: Parameters<typeof saveContact>[1]) =>
  run((a) => saveContact(a, input));
export const saveFaqAction = async (input: Parameters<typeof saveFaq>[1]) =>
  run((a) => saveFaq(a, input));
export const deleteFaqAction = async (id: string) => run((a) => deleteFaq(a, id));
