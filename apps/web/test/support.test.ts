import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@agrilink/db";
import type { Actor } from "@agrilink/validation/permissions";
import {
  allFaqs,
  deleteFaq,
  getAbout,
  publicFaqs,
  saveAbout,
  saveContact,
  saveFaq,
} from "@/server/site/content";
import { DEFAULT_ABOUT } from "@/server/site/defaults";
import { smsOutbox } from "@/server/sms";
import {
  chatForAdmin,
  guestToken,
  myChat,
  readGuestToken,
  replyToChat,
  searchChats,
  sendToAdmin,
  setChatStatus,
} from "@/server/support/service";
import { makeOrgWithMember, resetDb } from "./helpers";

const IP = "10.0.0.1";
const guest = { name: "Mariatu", contact: "076 123 456" };
let admin: Actor;
let coop: Actor;

beforeAll(() => resetDb());
beforeEach(async () => {
  await resetDb();
  admin = (await makeOrgWithMember("PLATFORM", "SUPER_ADMIN")).actor;
  coop = (await makeOrgWithMember("COOPERATIVE", "COOP_ADMIN")).actor;
});

/** The person closed the page a while ago. */
const away = (id: string) =>
  prisma.supportThread.update({
    where: { id },
    data: { personReadAt: new Date(Date.now() - 3600_000) },
  });
const bells = (userId: string, templateKey: string) =>
  prisma.notification.count({ where: { userId, templateKey, channel: "IN_APP" } });

describe("messages to the SaloneFarm team", () => {
  it("keeps one conversation per account, also when first messages arrive together", async () => {
    const me = { userId: coop.userId };
    await Promise.all(Array.from({ length: 8 }, (_, i) => sendToAdmin(me, { body: `${i}` }, IP)));
    expect(await prisma.supportThread.count()).toBe(1);
    expect((await myChat(me))?.messages).toHaveLength(8);
  });

  it("lets a visitor back in only with a genuine token, and never into an account's conversation", async () => {
    const mine = await sendToAdmin(null, { body: "Hello", ...guest }, IP);
    const theirs = await sendToAdmin({ userId: coop.userId }, { body: "Private" }, IP);
    expect(mine.guestContact).toBe("+23276123456");
    expect(readGuestToken(guestToken(mine.id))).toEqual({ threadId: mine.id });
    const sig = guestToken(mine.id).split(".")[1];
    for (const bad of [undefined, "", mine.id, `${theirs.id}.${sig}`, `${mine.id}.x`])
      expect(readGuestToken(bad)).toBeNull();
    // Even a valid token does not open the conversation of an account.
    expect(await myChat(readGuestToken(guestToken(theirs.id))!)).toBeNull();
  });

  it("needs a name and a way to answer from a visitor, and a message from everyone", async () => {
    await expect(sendToAdmin(null, { body: "Hi" }, IP)).rejects.toThrow();
    await expect(
      sendToAdmin(null, { body: "Hi", name: "A", contact: "call me" }, IP),
    ).rejects.toThrow();
    await expect(sendToAdmin(null, { body: "  ", ...guest }, IP)).rejects.toThrow();
    await expect(sendToAdmin(null, { body: "x".repeat(2001), ...guest }, IP)).rejects.toThrow();
    expect(await prisma.supportThread.count()).toBe(0);
  });

  it("limits new conversations per address and messages per conversation", async () => {
    for (let i = 0; i < 5; i++) await sendToAdmin(null, { body: "Hi", ...guest }, IP);
    await expect(sendToAdmin(null, { body: "Hi", ...guest }, IP)).rejects.toThrow(/many messages/);
    const me = { userId: coop.userId };
    for (let i = 0; i < 20; i++) await sendToAdmin(me, { body: `${i}` }, "10.0.0.2");
    await expect(sendToAdmin(me, { body: "21" }, "10.0.0.2")).rejects.toThrow(/many messages/);
  });

  it("is for admins only on the other side", async () => {
    const t = await sendToAdmin({ userId: coop.userId }, { body: "Hello" }, IP);
    await expect(searchChats(coop, {})).rejects.toThrow();
    await expect(chatForAdmin(coop, t.id)).rejects.toThrow();
    await expect(replyToChat(coop, t.id, { body: "x" })).rejects.toThrow();
    await expect(setChatStatus(coop, t.id, "CLOSED")).rejects.toThrow();
  });

  it("rings the admin once for a run of messages and again after an answer", async () => {
    const me = { userId: coop.userId };
    const t = await sendToAdmin(me, { body: "One" }, IP);
    await sendToAdmin(me, { body: "Two" }, IP);
    expect(await bells(admin.userId, "support.new")).toBe(1);
    await replyToChat(admin, t.id, { body: "Answer" });
    await sendToAdmin(me, { body: "Three" }, IP);
    expect(await bells(admin.userId, "support.new")).toBe(2);
    expect(smsOutbox()).toHaveLength(0);
  });

  it("sends one SMS until the person looks, and none to someone reading along", async () => {
    const me = { userId: coop.userId };
    const t = await sendToAdmin(me, { body: "Hello" }, IP);
    expect(await replyToChat(admin, t.id, { body: "While they read" })).toEqual({ told: false });
    expect(await bells(coop.userId, "support.reply")).toBe(1);

    await away(t.id);
    expect(await replyToChat(admin, t.id, { body: "First" })).toEqual({ told: true });
    expect(await replyToChat(admin, t.id, { body: "Second" })).toEqual({ told: false });
    expect(smsOutbox()).toHaveLength(1);
    expect(smsOutbox()[0]!.body).toContain("/messages");
    expect(smsOutbox()[0]!.body).not.toContain("First");

    await myChat(me); // looks: the bell is read too
    expect(
      await prisma.notification.count({
        where: { userId: coop.userId, channel: "IN_APP", readAt: null },
      }),
    ).toBe(0);
    const later = await prisma.supportThread.findUniqueOrThrow({ where: { id: t.id } });
    await prisma.supportThread.update({
      where: { id: t.id },
      data: {
        toldAt: new Date(later.personReadAt!.getTime() - 7200_000),
        personReadAt: new Date(later.personReadAt!.getTime() - 3600_000),
      },
    });
    expect(await replyToChat(admin, t.id, { body: "Third" })).toEqual({ told: true });
  });

  it("gives a visitor a private link by SMS, or nothing for an email address", async () => {
    const byPhone = await sendToAdmin(null, { body: "Hi", ...guest }, IP);
    await away(byPhone.id);
    await replyToChat(admin, byPhone.id, { body: "Hello Mariatu" });
    expect(smsOutbox().at(-1)!.body).toContain(guestToken(byPhone.id));
    // The link opens the conversation, so it is not kept readable.
    const row = await prisma.notification.findFirstOrThrow({
      where: { templateKey: "support.replyGuest" },
    });
    expect(row.renderedBody).not.toContain(guestToken(byPhone.id));

    const byMail = await sendToAdmin(
      null,
      { body: "Hi", name: "Joe", contact: "joe@example.com" },
      IP,
    );
    await away(byMail.id);
    expect(await replyToChat(admin, byMail.id, { body: "Hello" })).toEqual({ told: false });
    expect(smsOutbox()).toHaveLength(1);
  });

  it("hides who answered from the person, and opens a closed conversation on a new message", async () => {
    const me = { userId: coop.userId };
    const t = await sendToAdmin(me, { body: "Hello" }, IP);
    await replyToChat(admin, t.id, { body: "Answer" });
    expect((await myChat(me))!.messages[1]).toMatchObject({ fromAdmin: true, author: null });
    expect((await chatForAdmin(admin, t.id)).chat.messages[1]!.author).toBe("SUPER_ADMIN user");

    await setChatStatus(admin, t.id, "CLOSED");
    expect((await myChat(me))!.status).toBe("CLOSED");
    expect((await searchChats(admin, { filter: "closed" })).total).toBe(1);
    await sendToAdmin(me, { body: "One more thing" }, IP);
    const open = await searchChats(admin, { filter: "waiting", q: "coop_admin" });
    expect(open.rows.map((r) => r.id)).toEqual([t.id]);
    // Message texts stay out of the audit log.
    const log = JSON.stringify(await prisma.auditLog.findMany());
    expect(log).toContain("support.closed");
    expect(log).not.toContain("One more thing");
  });
});

describe("texts of the public pages", () => {
  const faq = {
    category: "GENERAL" as const,
    questionEn: "What?",
    answerEn: "This.",
    questionKri: "",
    answerKri: "",
    sort: 1,
    published: true,
  };

  it("shows the built-in About page until an admin saves another", async () => {
    expect(await getAbout()).toEqual(DEFAULT_ABOUT);
    await saveAbout(admin, { ...DEFAULT_ABOUT, en: { ...DEFAULT_ABOUT.en, title: "Us" } });
    expect((await getAbout()).en.title).toBe("Us");
    await expect(
      saveAbout(admin, { ...DEFAULT_ABOUT, kri: { ...DEFAULT_ABOUT.kri, title: "", vision: "" } }),
    ).rejects.toThrow();
  });

  it("checks contact details; empty fields are fine", async () => {
    const empty = {
      phone: "",
      whatsapp: "",
      email: "",
      addressEn: "",
      addressKri: "",
      hoursEn: "",
      hoursKri: "",
    };
    await saveContact(admin, { ...empty, email: "help@example.com" });
    await expect(saveContact(admin, { ...empty, email: "nope" })).rejects.toThrow();
    await expect(saveContact(admin, { ...empty, phone: "javascript:1" })).rejects.toThrow();
    expect(await prisma.auditLog.count({ where: { action: "site.updated" } })).toBe(1);
  });

  it("shows published questions, in Krio only when both parts are translated", async () => {
    const a = await saveFaq(admin, faq);
    await saveFaq(admin, { ...faq, questionEn: "Hidden?", published: false });
    expect((await publicFaqs("en")).flatMap((g) => g.items.map((i) => i.question))).toEqual([
      "What?",
    ]);
    await saveFaq(admin, { ...faq, id: a.id, questionKri: "Wetin?" });
    expect((await publicFaqs("kri"))[0]!.items[0]!.question).toBe("What?");
    await saveFaq(admin, { ...faq, id: a.id, questionKri: "Wetin?", answerKri: "Dis." });
    expect((await publicFaqs("kri"))[0]!.items[0]).toMatchObject({
      question: "Wetin?",
      answer: "Dis.",
    });
    await deleteFaq(admin, a.id);
    expect(await publicFaqs("en")).toEqual([]);
  });

  it("can only be changed by an admin", async () => {
    await expect(allFaqs(coop)).rejects.toThrow();
    await expect(saveFaq(coop, faq)).rejects.toThrow();
    await expect(deleteFaq(coop, "x")).rejects.toThrow();
    await expect(saveAbout(coop, DEFAULT_ABOUT)).rejects.toThrow();
    await expect(saveContact(coop, {})).rejects.toThrow();
  });
});
