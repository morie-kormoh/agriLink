"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { type TemplateKey, TEMPLATE_KEYS } from "@agrilink/i18n";
import { getCurrentUser, requireActor } from "@/server/auth/actor";
import { type ActionResult, toActionError } from "@/server/errors";
import { markRead, resendNotification, saveTemplate } from "@/server/notify/service";

export async function markReadAction(id?: string): Promise<ActionResult> {
  try {
    const { user } = await getCurrentUser();
    await markRead(user.id, id);
    revalidatePath("/notifications");
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

export async function resendNotificationAction(
  id: string,
): Promise<ActionResult<{ sent: boolean }>> {
  try {
    const { actor } = await requireActor(["SUPER_ADMIN"]);
    const n = await resendNotification(actor, id);
    revalidatePath("/admin/notifications");
    return { ok: true, data: { sent: n.status === "SENT" || n.status === "DELIVERED" } };
  } catch (e) {
    return toActionError(e);
  }
}

const templateSchema = z.object({
  key: z.enum(TEMPLATE_KEYS as [TemplateKey, ...TemplateKey[]]),
  locale: z.enum(["en", "kri"]),
  body: z.string().max(2000).nullable(),
});

export async function saveTemplateAction(
  input: z.input<typeof templateSchema>,
): Promise<ActionResult> {
  try {
    const { actor } = await requireActor(["SUPER_ADMIN"]);
    await saveTemplate(actor, templateSchema.parse(input));
    revalidatePath("/admin/templates");
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}
