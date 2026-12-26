import { describe, expect, it } from "vitest";
import { smsSize, toGsm } from "../gsm";
import {
  MAX_SMS_SEGMENTS,
  SMS_TEMPLATES,
  TEMPLATE_KEYS,
  checkTemplateBody,
  placeholders,
  renderBody,
  renderTemplate,
} from "../templates";

describe("GSM-7", () => {
  it("turns Krio letters and typography into plain letters", () => {
    expect(toGsm("Nɔ ɛva sheb — “kod” ŋ… 👋")).toBe('No eva sheb - "kod" ng... ');
    expect(smsSize(toGsm("ɔɛŋ’–")).encoding).toBe("GSM-7");
  });

  it("counts parts for GSM-7 and UCS-2", () => {
    expect(smsSize("a".repeat(160))).toMatchObject({ segments: 1, length: 160 });
    expect(smsSize("a".repeat(161)).segments).toBe(2);
    expect(smsSize("a".repeat(306)).segments).toBe(2);
    expect(smsSize("a".repeat(307)).segments).toBe(3);
    expect(smsSize("€".repeat(80)).length).toBe(160);
    expect(smsSize("ɔ".repeat(70))).toMatchObject({ encoding: "UCS-2", segments: 1 });
    expect(smsSize("ɔ".repeat(71)).segments).toBe(2);
  });
});

describe("SMS templates", () => {
  for (const key of TEMPLATE_KEYS)
    for (const locale of ["en", "kri"] as const)
      it(`${key} (${locale}) fits ${MAX_SMS_SEGMENTS} SMS and uses only known values`, () => {
        const tpl = SMS_TEMPLATES[key];
        expect(checkTemplateBody(key, locale, tpl.body[locale])).toBeNull();
        const text = toGsm(renderTemplate(key, locale, tpl.sample));
        expect(smsSize(text)).toMatchObject({ encoding: "GSM-7" });
        expect(smsSize(text).segments).toBeLessThanOrEqual(MAX_SMS_SEGMENTS);
        expect(text).not.toMatch(/[{}]|undefined/);
        expect(placeholders(tpl.body.kri)).toEqual(placeholders(tpl.body.en));
      });

  it("leaves out optional parts", () => {
    const vars = { org: "Co-op", qty: "10kg", crop: "Rice", price: "Le 4", gross: "Le 40" };
    expect(
      renderTemplate("purchase.receipt", "en", {
        ...vars,
        bags: "0",
        grade: "none",
        deductions: "none",
        net: "Le 40",
        ref: "PUR-1",
      }),
    ).toBe(
      "SaloneFarm: Co-op bought 10kg Rice @ Le 4 = Le 40. Net Le 40. Reply 1 to confirm, 2 to report a problem. Ref PUR-1",
    );
  });

  it("keeps names with quotes, braces and tags as they are", () => {
    expect(renderBody("Hi {name}", "en", { name: "O'Brien <b> {x}" })).toBe("Hi O'Brien <b> {x}");
  });

  it("explains what is wrong with an edited text", () => {
    expect(checkTemplateBody("auth.otp", "en", "Code {code")).toEqual({ code: "SYNTAX" });
    expect(checkTemplateBody("auth.otp", "en", "{code} {pin}")).toEqual({
      code: "UNKNOWN_VALUE",
      name: "pin",
    });
    expect(checkTemplateBody("auth.otp", "en", "Hello")).toEqual({
      code: "MISSING_VALUE",
      name: "code",
    });
    expect(checkTemplateBody("auth.otp", "en", `{code} ${"a".repeat(310)}`)).toEqual({
      code: "TOO_LONG",
    });
  });
});
