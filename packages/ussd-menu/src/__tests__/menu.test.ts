import { describe, expect, it } from "vitest";
import { smsSize } from "@agrilink/i18n/gsm";
import { ChannelError } from "../channel";
import { MAX_OPTIONS, MAX_SCREEN, compose } from "../compose";
import { STATES } from "../menus";
import { SIGNATURE_HEADER, signRequest, verifySignature } from "../sign";
import type { UssdRole } from "../channel";
import { ME, phone } from "./fake";

const PIN = "2580";

describe("screens", () => {
  it("compose keeps every page within 160 characters and 6 options, and loses nothing", () => {
    const options = Array.from({ length: 23 }, (_, i) => ({ label: `Option number ${i + 1}` }));
    const text = "A long explanation that needs more than one screen. ".repeat(6);
    const pages = compose(text, options, { back: "0 Back 00 Home", more: "98 More" });
    const seen = new Set<number>();
    for (const [i, p] of pages.entries()) {
      expect(p.text.length).toBeLessThanOrEqual(MAX_SCREEN);
      expect(Object.keys(p.keys).length).toBeLessThanOrEqual(MAX_OPTIONS);
      expect(p.more).toBe(i < pages.length - 1);
      Object.values(p.keys).forEach((k) => seen.add(k));
    }
    expect(seen.size).toBe(23);
  });

  /** Walk every option from the first screen, with typed answers that move forward. */
  async function crawl(role: UssdRole | "GUEST", locale: "en" | "kri") {
    const me =
      role === "GUEST"
        ? { ...ME, registered: false, roles: [], locale }
        : { ...ME, roles: [role], locale };
    const ANSWERS: Record<string, string> = {
      PIN,
      SAV_PCT_ASK: "15",
      SAV_EARLY_ASK: "500",
      LOAN_REPAY_ASK: "500",
      EXPENSE_AMOUNT: "500",
      HARVEST_KG: "120",
      REG_PHONE: "076123456",
      REG_NAME: "Mariama Kamara",
      REG_COMMUNITY: "Makarie",
      REG_ACRES: "2.5",
      VOUCHER: "ABCDEFGH",
      VOUCHER_QTY: "2",
      VOUCHER_OTP: "123456",
      AGENT_STATUS: "076123456",
      PROFILE_PIN_NEW: "7391",
      PROFILE_PIN_REPEAT: "7391",
    };
    const visited = new Set<string>();
    const queue: string[][] = [[]];
    while (queue.length) {
      const path = queue.shift()!;
      const p = phone({ me });
      let screen = await p.dial();
      if (path.length) screen = await p.press(...path);
      expect(p.errors).toEqual([]);
      const body = screen.slice(4);
      expect(body.length, `${path.join("*")}: ${body}`).toBeLessThanOrEqual(MAX_SCREEN);
      expect(smsSize(body).encoding, body).toBe("GSM-7");
      if (screen.startsWith("END")) continue;
      const session = [
        ...(p.store as unknown as { data: Map<string, unknown> }).data.entries(),
      ].find(([k]) => k.startsWith("s:"))![1] as {
        stack: string[];
        pages: { keys: object; more: boolean }[];
        page: number;
        data: { pinNext?: string };
      };
      const top = session.stack.at(-1)!;
      // One example of a list is enough; every page of it is looked at.
      const mark = `${top}/${session.page}/${top === "PIN" ? session.data.pinNext : ""}`;
      if (visited.has(mark)) continue;
      visited.add(mark);
      if (STATES[top]!.input) queue.push([...path, ANSWERS[top] ?? PIN]);
      else {
        const page = session.pages[session.page]!;
        for (const k of Object.keys(page.keys)) queue.push([...path, k]);
        if (page.more) queue.push([...path, "98"]);
      }
    }
    return new Set([...visited].map((v) => v.split("/")[0]!));
  }

  it.each(["en", "kri"] as const)("every screen fits a feature phone (%s)", async (locale) => {
    const seen = new Set<string>();
    for (const role of ["FARMER", "AGRO_DEALER", "AGENT", "GUEST"] as const)
      for (const s of await crawl(role, locale)) seen.add(s);
    // Shown only in passing, on first dial or after a drop: covered below.
    const elsewhere =
      /^(END_|RESUME|ROLE|LANG_FIRST|NEWPIN|LANG_SAVE|LANG_GUEST_SET|MONEY_SMS|LOAN_VOUCHER_SMS)/;
    const missed = Object.keys(STATES).filter((s) => !seen.has(s) && !elsewhere.test(s));
    expect(missed).toEqual([]);
  });
});

describe("moving around", () => {
  it("back, home, wrong choices and pages", async () => {
    const p = phone();
    const home = await p.dial();
    expect(home).toMatch(/^CON SaloneFarm: Aminata\n1 My Money/);
    expect(await p.press("4")).toContain("1 Add expense");
    expect(await p.press("9")).toMatch(/Not on the list[\s\S]*1 Add expense/);
    expect(await p.press("2")).toContain("1 Sweet potato 0");
    const second = await p.press("98");
    expect(second).not.toContain("1 Sweet potato 0");
    expect(await p.press("0")).toContain("1 Add expense");
    expect(await p.press("2", "00")).toBe(home);
  });

  it("asks for the PIN once for reading, and always for a decision", async () => {
    const p = phone();
    await p.dial();
    expect(await p.press("1", "1")).toContain("Enter your SaloneFarm PIN");
    expect(await p.press(PIN)).toContain("Received in total: Le 1,248,250.50");
    expect(await p.press("00", "3", "1")).toContain("Loan offers");
    // All terms first, then "Accept".
    expect(await p.press("1")).not.toContain("Accept");
    expect(await p.press("1")).toMatch(/^CON Not on the list/);
    let screen = "98 More";
    while (screen.includes("98 More")) screen = await p.press("98");
    expect(screen).toMatch(/within 24 hours[\s\S]*1 Accept/);
    expect(await p.press("1")).toContain("Enter your PIN to accept");
    expect(await p.press(PIN)).toMatch(/^END You accepted loan LN-000123/);
    expect(p.calls.at(-1)).toEqual({ action: "acceptLoan", input: { loanId: "l1", pin: PIN } });
  });

  it("shows all insurance terms before the PIN", async () => {
    const p = phone();
    await p.dial();
    expect(await p.press("3", "5", "1", PIN)).toContain("Rice Rain Cover");
    let screen = await p.press("0", "2", "1");
    expect(screen).not.toContain("Accept");
    while (screen.includes("98 More")) screen = await p.press("98");
    expect(screen).toMatch(/does not pay[\s\S]*1 Accept/);
    expect(p.calls.some((c) => c.action === "buyInsurance")).toBe(false);
    expect(await p.press("1", PIN)).toMatch(/^END Agreed/);
    expect(p.calls.at(-1)).toEqual({
      action: "buyInsurance",
      input: { productId: "ins1", pin: PIN },
    });
  });

  it("reaches a balance in at most 5 screens after the PIN", async () => {
    const p = phone();
    await p.dial();
    await p.press("1", "1", PIN);
    expect(p.log()!.steps).toHaveLength(3);
  });

  it("wrong PIN: tries left, then locked", async () => {
    const p = phone({ verifyPin: { ok: false, locked: false, remaining: 2 } });
    await p.dial();
    expect(await p.press("1", "1", "1111")).toMatch(/^CON Wrong PIN. 2 tries left/);
    p.over.verifyPin = { ok: false, locked: true, remaining: 0 };
    expect(await p.press("1112")).toMatch(/^END Your PIN is locked/);
  });

  it("a mistake can be corrected, a refusal ends, a fault says sorry", async () => {
    const p = phone({
      acceptLoan: new ChannelError("VALIDATION", "Wrong PIN. 2 attempt(s) left."),
    });
    await p.dial();
    let screen = await p.press("3", "1", PIN, "1");
    while (screen.includes("98 More")) screen = await p.press("98");
    await p.press("1");
    expect(await p.press("9999")).toMatch(/^CON Wrong PIN. 2 attempt\(s\) left/);
    p.over.acceptLoan = new ChannelError("CONFLICT", "This offer can no longer be accepted.");
    expect(await p.press(PIN)).toBe("END This offer can no longer be accepted.");

    const q = phone({ balance: new Error("boom") });
    await q.dial();
    expect(await q.press("1", "1", PIN)).toMatch(/^END SaloneFarm has a problem now/);
    expect(q.log()!.outcome).toBe("ERROR");
  });
});

describe("first dial", () => {
  it("language, then a PIN typed twice, then the menu", async () => {
    const p = phone({ me: { ...ME, pinSet: false } });
    expect(await p.dial()).toContain("2 Krio");
    expect(await p.press("2")).toContain("Pik wan sikrit PIN");
    expect(await p.press("1234")).toContain("nɔto".replace("ɔ", "o"));
    expect(await p.press("7391")).toContain("Rayt di sem PIN bak");
    expect(await p.press("7392")).toContain("nɔto di sem".replace("ɔ", "o"));
    expect(await p.press("7391", "7391")).toContain("1 Mi Moni");
    expect(p.calls.filter((c) => c.action === "setPin")).toEqual([
      { action: "setPin", input: { pin: "7391" } },
    ]);
  });

  it("someone new registers after agreeing", async () => {
    const p = phone({ me: { ...ME, registered: false, roles: [] } });
    await p.dial();
    expect(await p.press("1", "1")).toContain("Do you agree?");
    const end = await p.press("1", "Mariama Kamara", "1", "1", "2", "Makarie", "1", "2.5");
    expect(end).toMatch(/^END Registered. SaloneFarm ID: AP-BOM-000777/);
    expect(p.calls.at(-1)!.input).toMatchObject({
      fullName: "Mariama Kamara",
      gender: "FEMALE",
      districtId: "d0",
      chiefdomId: "ch1",
      sizeAcres: "2.5",
      phone: null,
    });
    const q = phone({ me: { ...ME, registered: false, roles: [] } });
    await q.dial();
    expect(await q.press("1", "1", "2")).toMatch(/^END Nothing was saved/);
    expect(q.calls.some((c) => c.action === "register")).toBe(false);
  });

  it("someone with two roles chooses; suspended and office accounts get no menu", async () => {
    const p = phone({ me: { ...ME, roles: ["FARMER", "AGENT"] } });
    expect(await p.dial()).toContain("2 Agent");
    expect(await p.press("2")).toContain("1 Register farmer");
    expect(await phone({ me: { ...ME, blocked: true } }).dial()).toMatch(/^END Your SaloneFarm/);
    expect(await phone({ me: { ...ME, roles: [] } }).dial()).toMatch(/^END This menu is for/);
  });
});

describe("sessions", () => {
  it("a dropped session continues where it stopped, asking the PIN again for private screens", async () => {
    const p = phone();
    await p.dial();
    await p.press("2", "2", PIN, "1", "15"); // at "enter your PIN" for 15 %
    expect(await p.dial()).toContain("Continue where you stopped?");
    expect(await p.press("1")).toContain("Enter your SaloneFarm PIN");
    expect(await p.press(PIN)).toContain("Save 15% of each sale?");
    expect(await p.press(PIN)).toMatch(/^END Done. 15%/);
    expect(await p.dial()).toContain("1 My Money"); // nothing left to continue
    await p.press("1", "1", PIN); // only looked at the balance
    expect(await p.dial()).toContain("1 My Money");
  });

  it("the same request twice acts once", async () => {
    const p = phone();
    await p.dial();
    await p.press("4", "1", "2", "500");
    const [a, b] = await Promise.all([p.repeat(), p.repeat()]);
    expect(a).toBe(b);
    expect(a).toMatch(/^END Saved: Workers Le 500/);
    expect(p.calls.filter((c) => c.action === "addExpense")).toHaveLength(1);
    expect(await p.press("1")).toBe(a); // after the end nothing more happens
  });

  it("two identical requests at the same moment act once", async () => {
    const p = phone();
    await p.dial();
    await p.press("4", "1", "2");
    const first = p.press("500");
    const second = p.repeat();
    expect(await first).toBe(await second);
    expect(p.calls.filter((c) => c.action === "addExpense")).toHaveLength(1);
  });

  it("never keeps or logs a PIN or a code", async () => {
    const p = phone();
    const store = p.store as unknown as { data: Map<string, unknown> };
    const dumps: string[] = [];
    const press = async (...keys: string[]) => {
      for (const k of keys) {
        await p.press(k);
        dumps.push(JSON.stringify([...store.data]), JSON.stringify(p.log()));
      }
    };
    await p.dial();
    await press("6", PIN, "1", PIN, "73915", "73915");
    expect(p.calls.at(-1)).toEqual({ action: "setPin", input: { pin: "73915" } });
    expect(dumps.join()).not.toMatch(/2580|73915/);
    expect(p.log()!.steps.map((s) => s.input)).toEqual(["6", "****", "1", "****", "****", "****"]);

    const d = phone({ me: { ...ME, roles: ["AGRO_DEALER"] } });
    await d.dial();
    await d.press("1", "abcdefgh", "1", "2", "123456");
    expect(JSON.stringify(d.log())).not.toContain("123456");
  });

  it("50 people at once stay well under a second each", async () => {
    const times = await Promise.all(
      Array.from({ length: 50 }, async (_, i) => {
        const p = phone({}, { number: `+2327710${String(i).padStart(4, "0")}` });
        const start = performance.now();
        await p.dial();
        await p.press("1", "1", PIN, "00", "4", "3");
        return (performance.now() - start) / 7;
      }),
    );
    times.sort((a, b) => a - b);
    expect(times[47]!).toBeLessThan(1000);
  });
});

it("signatures: right key, path, body and time only", () => {
  const now = 1_800_000_000_000;
  const input = { timestamp: String(now), path: "/api/x", body: "{}" };
  const signature = signRequest("secret", input.timestamp, input.path, input.body);
  const check = (over: object, key = "secret", at = now) =>
    verifySignature(key, { ...input, signature, ...over }, at);
  expect(check({})).toBe(true);
  expect(check({}, "other")).toBe(false);
  expect(check({ body: '{"a":1}' })).toBe(false);
  expect(check({ path: "/api/y" })).toBe(false);
  expect(check({ signature: null })).toBe(false);
  expect(check({}, "secret", now + 6 * 60_000)).toBe(false);
  expect(SIGNATURE_HEADER).toMatch(/^x-/);
});
