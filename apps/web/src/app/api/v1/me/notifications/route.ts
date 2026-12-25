import { z } from "zod";
import { v1 } from "@/server/api/v1";
import { listMyNotifications, markRead } from "@/server/notify/service";

/** GET ?page= → my messages, newest first, with the unread count. */
export const GET = v1(async ({ current, query }) => {
  const r = await listMyNotifications(current.user.id, { page: Number(query.get("page")) || 1 });
  return {
    data: r.items,
    meta: { page: r.page, pages: r.pages, total: r.total, unread: r.unread },
  };
});

/** POST { id? } → mark one message, or all, as read. */
export const POST = v1(async ({ current, body }) => {
  const { id } = z.object({ id: z.string().optional() }).parse(await body());
  return { data: await markRead(current.user.id, id) };
});
