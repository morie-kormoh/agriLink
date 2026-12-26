import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import kri from "../../messages/kri.json";
import { translateSplits } from "../sms";
import { renderTemplate } from "../templates";
import { translateText } from "../text";

function keys(obj: Record<string, unknown>, prefix = ""): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    k.startsWith("_")
      ? []
      : v && typeof v === "object"
        ? keys(v as Record<string, unknown>, `${prefix}${k}.`)
        : [`${prefix}${k}`],
  );
}

describe("Krio", () => {
  it("has a translation for every English message", () => {
    const k = new Set(keys(kri));
    expect(keys(en).filter((key) => !k.has(key))).toEqual([]);
  });

  it("translates server and validation messages", () => {
    expect(translateText("kri", "Enter your 4–5 digit PIN")).toBe("Put yu 4–5 nɔmba PIN");
    expect(translateText("kri", "Wrong PIN. 2 attempt(s) left.")).toBe("Rɔng PIN. 2 tray lɛf.");
    expect(translateText("en", "Enter your 4–5 digit PIN")).toBe("Enter your 4–5 digit PIN");
    expect(translateText("kri", "A message we have not translated")).toBe(
      "A message we have not translated",
    );
  });

  it("translates the payment breakdown and keeps the amounts", () => {
    expect(translateSplits("Savings Le 600, Co-op dues Le 80, You Le 3,320")).toBe(
      "Sev Le 600, Ko-op dyuz Le 80, Yu Le 3,320",
    );
    expect(translateText("kri", "Only 4 bag available.")).toBe("Na 4 bag nɔmɔ de.");
  });
});

describe("SaloneFarm Market SMS in Krio", () => {
  it("writes the pickup code and order messages", () => {
    const vars = { ref: "MKT-000001", code: "482913", delivery: "no", place: "Makeni Agro" };
    expect(renderTemplate("market.pickupCode", "kri", vars)).toBe(
      "SaloneFarm Makit: MKT-000001 dɔn kɔnfɔm. Yu pikɔp kod na 482913. Sho am na Makeni Agro. Nɔ gi ɛnibɔdi bifo yu gɛt yu tin dɛn.",
    );
    const cancelled = { ref: "MKT-000002", reason: "Out of stock", shop: "Bo Co-op" };
    expect(renderTemplate("market.cancelled", "kri", { ...cancelled, refund: "Le 1,650" })).toBe(
      "SaloneFarm Makit: MKT-000002 kansul: Out of stock. Bo Co-op go gi yu Le 1,650 bak.",
    );
    expect(renderTemplate("market.cancelled", "en", { ...cancelled, refund: "none" })).toBe(
      "SaloneFarm Market: MKT-000002 was cancelled: Out of stock.",
    );
  });
});
