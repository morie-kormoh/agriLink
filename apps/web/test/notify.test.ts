import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@agrilink/db";
import { POST as deliveryRoute } from "@/app/api/webhooks/sms/delivery/route";
import { requestOtp } from "@/server/auth/otp";
import { setSmsProviderForTests } from "@/server/notify/providers";
import { afterQuietHours, nextMorning } from "@/server/notify/schedule";
import {
  deliverDue,
  listMyNotifications,
  markRead,
  notify,
  resendNotification,
  saveTemplate,
  searchNotifications,
} from "@/server/notify/service";
import { smsOutbox } from "@/server/sms";
import { makeOrgWithMember, nextPhone, resetDb } from "./helpers";

const at = (s: string) => new Date(`2027-01-10T${s}:00.000Z`);
const reminder = (phone: string, now: Date, ref = "LN-000001") =>
  notify({
    phone,
    template: "loan.dueSoon",
    vars: { ref, date: "31/01/2027", amount: "Le 100" },
    now,
  });

beforeEach(async () => {
  setSmsProviderForTests(null);
  await resetDb();
});

describe("module 10 — quiet hours", () => {
  it("moves evening and night to 07:00 and leaves the day alone", () => {
    expect(afterQuietHours(at("06:59"))).toEqual(at("07:00"));
    expect(afterQuietHours(at("07:00"))).toEqual(at("07:00"));
    expect(afterQuietHours(at("19:59"))).toEqual(at("19:59"));
    expect(afterQuietHours(at("20:00"))).toEqual(new Date("2027-01-11T07:00:00.000Z"));
    expect(nextMorning(at("12:00"))).toEqual(new Date("2027-01-11T07:00:00.000Z"));
  });

  it("holds a reminder until morning, but sends receipts at night", async () => {
    const phone = nextPhone();
    const id = await reminder(phone, at("22:00"));
    expect(smsOutbox()).toHaveLength(0);
    expect(await deliverDue(new Date("2027-01-11T06:59:00.000Z"))).toEqual({ due: 0, sent: 0 });
    expect(await deliverDue(new Date("2027-01-11T07:00:00.000Z"))).toEqual({ due: 1, sent: 1 });
    expect((await prisma.notification.findUniqueOrThrow({ where: { id: id! } })).status).toBe(
      "SENT",
    );
    await notify({
      phone,
      template: "farmer.welcome",
      vars: { name: "A", id: "AP-BOM-000001" },
      now: at("23:00"),
    });
    expect(smsOutbox()).toHaveLength(2);
  });

  it("sends one reminder a day per phone and gives up after three full days", async () => {
    const phone = nextPhone();
    for (let i = 0; i < 4; i++) await reminder(phone, at("09:00"), `LN-00000${i}`);
    expect(smsOutbox()).toHaveLength(1);
    const rows = await prisma.notification.findMany({
      where: { phone },
      orderBy: { createdAt: "asc" },
    });
    expect(rows.map((r) => r.status)).toEqual(["SENT", "QUEUED", "QUEUED", "SUPPRESSED"]);
    expect(rows[1]!.sendAfter).toEqual(new Date("2027-01-11T07:00:00.000Z"));
    expect(rows[2]!.sendAfter).toEqual(new Date("2027-01-12T07:00:00.000Z"));
  });
});

describe("module 10 — sending", () => {
  it("sends the same dedupe key once, also when called at the same time", async () => {
    const phone = nextPhone();
    const send = () =>
      notify({
        phone,
        template: "farmer.welcome",
        vars: { name: "A", id: "AP-BOM-000001" },
        dedupeKey: "w:1",
      });
    await Promise.all([send(), send(), send()]);
    await send();
    expect(smsOutbox()).toHaveLength(1);
  });

  it("retries a failing gateway 3 times, then marks it failed", async () => {
    let calls = 0;
    const broken = {
      name: "broken",
      send: async () => {
        calls++;
        throw new Error("gateway down");
      },
      parseDeliveryReport: () => null,
    };
    setSmsProviderForTests(broken);
    const phone = nextPhone();
    await notify({ phone, template: "purchase.confirmed", vars: { ref: "PUR-1" } });
    const row = () => prisma.notification.findFirstOrThrow({ where: { phone } });
    expect(await row()).toMatchObject({ status: "QUEUED", attempts: 1, error: "gateway down" });
    await deliverDue(new Date()); // too early
    expect(calls).toBe(1);
    await deliverDue(new Date(Date.now() + 60_000));
    await deliverDue(new Date(Date.now() + 10 * 60_000));
    expect(await row()).toMatchObject({ status: "FAILED", attempts: 3 });
    await deliverDue(new Date(Date.now() + 3_600_000));
    expect(calls).toBe(3);

    setSmsProviderForTests(null);
    const { actor } = await makeOrgWithMember("PLATFORM", "SUPER_ADMIN");
    const failed = await row();
    expect(await resendNotification(actor, failed.id)).toMatchObject({ status: "SENT" });
    expect(smsOutbox().filter((m) => m.to === phone)).toHaveLength(1);
  });

  it("two workers never send the same message twice", async () => {
    const phone = nextPhone();
    await reminder(phone, at("22:00"));
    const morning = new Date("2027-01-11T08:00:00.000Z");
    await Promise.all([deliverDue(morning), deliverDue(morning), deliverDue(morning)]);
    expect(smsOutbox()).toHaveLength(1);
  });

  it("updates the status from a delivery report with the right secret only", async () => {
    const phone = nextPhone();
    await notify({ phone, template: "purchase.confirmed", vars: { ref: "PUR-1" } });
    const n = await prisma.notification.findFirstOrThrow({ where: { phone } });
    const post = (secret: string, body: object) =>
      deliveryRoute(
        new Request("http://localhost/api/webhooks/sms/delivery", {
          method: "POST",
          headers: { "content-type": "application/json", "x-webhook-secret": secret },
          body: JSON.stringify(body),
        }),
      );
    const report = { messageId: n.providerRef, status: "DELIVRD" };
    expect((await post("wrong", report)).status).toBe(401);
    expect((await post("webhook-secret-for-tests", report)).status).toBe(200);
    const after = await prisma.notification.findUniqueOrThrow({ where: { id: n.id } });
    expect(after.status).toBe("DELIVERED");
    // A late failure report doesn't undo a delivery.
    await post("webhook-secret-for-tests", { ...report, status: "failed" });
    expect((await prisma.notification.findUniqueOrThrow({ where: { id: n.id } })).status).toBe(
      "DELIVERED",
    );
  });
});

describe("module 10 — language, codes and the bell", () => {
  it("writes Krio with plain letters in SMS and proper letters under the bell", async () => {
    const phone = nextPhone();
    const user = await prisma.user.create({ data: { phone, locale: "kri" } });
    await notify({
      userId: user.id,
      template: "farmer.welcome",
      vars: { name: "Aminata", id: "AP-BOM-000001" },
    });
    expect(smsOutbox()[0]!.body).toContain("Welkom na SaloneFarm, Aminata");
    const inbox = await listMyNotifications(user.id);
    expect(inbox.items[0]!.body).toContain("Wɛlkɔm na SaloneFarm, Aminata");
    expect(inbox.unread).toBe(1);
    const other = await prisma.user.create({ data: { phone: nextPhone() } });
    expect(await markRead(other.id, inbox.items[0]!.id)).toEqual({ updated: 0 });
    expect(await markRead(user.id, inbox.items[0]!.id)).toEqual({ updated: 1 });
    expect((await listMyNotifications(user.id)).unread).toBe(0);
  });

  it("hides codes in the log, never shows them under the bell and never resends them", async () => {
    const phone = nextPhone();
    const user = await prisma.user.create({ data: { phone } });
    await requestOtp(phone);
    const code = /\d{6}/.exec(smsOutbox()[0]!.body)![0];
    const { actor } = await makeOrgWithMember("PLATFORM", "SUPER_ADMIN");
    const log = await searchNotifications(actor, { phone });
    expect(log.rows).toHaveLength(1);
    expect(JSON.stringify(log.rows)).not.toContain(code);
    expect((await listMyNotifications(user.id)).total).toBe(0);
    await expect(resendNotification(actor, log.rows[0]!.id)).rejects.toThrow(/Codes can't/);
    const coop = await makeOrgWithMember("COOPERATIVE", "COOP_ADMIN");
    await expect(searchNotifications(coop.actor)).rejects.toThrow();
  });

  it("uses an admin's wording, refuses a broken one, and can go back", async () => {
    const { actor } = await makeOrgWithMember("PLATFORM", "SUPER_ADMIN");
    const key = "farmer.welcome" as const;
    const vars = { name: "Aminata", id: "AP-BOM-000001" };
    await expect(saveTemplate(actor, { key, locale: "en", body: "Hi {name}" })).rejects.toThrow(
      /must contain \{id\}/,
    );
    await saveTemplate(actor, { key, locale: "en", body: "Kushe {name}! ID {id}" });
    await notify({ phone: nextPhone(), template: key, vars });
    expect(smsOutbox().at(-1)!.body).toBe("Kushe Aminata! ID AP-BOM-000001");
    await saveTemplate(actor, { key, locale: "en", body: null });
    await notify({ phone: nextPhone(), template: key, vars });
    expect(smsOutbox().at(-1)!.body).toContain("Welcome to SaloneFarm, Aminata");
  });
});
