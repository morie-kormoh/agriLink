import { NextResponse } from "next/server";
import { api } from "@/server/api";
import { requireActor } from "@/server/auth/actor";
import { currentPerson } from "@/server/support/person";
import { chatForAdmin, myChat } from "@/server/support/service";

export const dynamic = "force-dynamic";

/** An open chat asks this for new messages: the person's own, or with ?thread= an admin's view. */
export const GET = api(async (req: Request) => {
  const id = new URL(req.url).searchParams.get("thread");
  if (id) {
    const { actor } = await requireActor(["SUPER_ADMIN"]);
    return NextResponse.json((await chatForAdmin(actor, id)).chat);
  }
  const person = await currentPerson();
  return NextResponse.json(person ? await myChat(person) : null);
});
