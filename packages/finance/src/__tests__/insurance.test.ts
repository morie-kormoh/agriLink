import { describe, expect, it } from "vitest";
import {
  type TriggerSpec,
  claimAmount,
  coverDisclosure,
  evaluateTrigger,
  periodInCover,
  premiumFor,
  sumInsured,
} from "../insurance";

const drought: TriggerSpec = {
  metric: "RAINFALL_MM",
  direction: "BELOW",
  tiers: [
    { threshold: "100", payoutPct: "30" },
    { threshold: "50", payoutPct: "100" },
  ],
  byDistrict: { ken: [{ threshold: "200", payoutPct: "50" }] },
};

describe("premium and sum insured", () => {
  it("uses the fixed sum or the loan amount", () => {
    expect(sumInsured("FIXED", "1500", "800")).toBe("1500.00");
    expect(sumInsured("LOAN_AMOUNT", null, "800")).toBe("800.00");
    expect(() => sumInsured("LOAN_AMOUNT", "1500", null)).toThrow();
  });
  it("rounds the premium to the cent", () => {
    expect(premiumFor("1500", "8")).toBe("120.00");
    expect(premiumFor("333.33", "7.5")).toBe("25.00");
  });
});

describe("triggers", () => {
  it("pays the highest step that is reached, and nothing exactly on the line", () => {
    expect(evaluateTrigger(drought, "bom", "100")).toEqual({ triggered: false, payoutPct: null });
    expect(evaluateTrigger(drought, "bom", "99.9").payoutPct).toBe("30.00");
    expect(evaluateTrigger(drought, "bom", 10).payoutPct).toBe("100.00");
  });
  it("uses a district's own steps", () => {
    expect(evaluateTrigger(drought, "ken", 150).payoutPct).toBe("50.00");
  });
  it("supports too much rain", () => {
    const flood = {
      ...drought,
      direction: "ABOVE" as const,
      tiers: [{ threshold: "600", payoutPct: "40" }],
    };
    expect(evaluateTrigger(flood, "bom", 600).triggered).toBe(false);
    expect(evaluateTrigger(flood, "bom", 601).payoutPct).toBe("40.00");
  });
  it("never pays more than the sum insured in total", () => {
    expect(claimAmount("1000", "30", "0")).toBe("300.00");
    expect(claimAmount("1000", "100", "300")).toBe("700.00");
    expect(claimAmount("1000", "30", "1000")).toBe("0.00");
  });
  it("counts whole months inside the cover only", () => {
    const from = new Date("2027-05-15");
    const to = new Date("2027-10-31");
    expect(periodInCover("2027-05", from, to)).toBe(false);
    expect(periodInCover("2027-06", from, to)).toBe(true);
    expect(periodInCover("2027-10", from, to)).toBe(true);
    expect(periodInCover("2027-11", from, to)).toBe(false);
  });
});

describe("terms", () => {
  const base = {
    insurerName: "Insurer",
    productName: "Rain cover",
    premiumLe: "120",
    sumInsuredLe: "1500",
    enrolBy: new Date("2027-05-01"),
    coverFrom: new Date("2027-05-01"),
    coverTo: new Date("2027-10-31"),
    spec: drought,
    districtId: "bom",
    districtName: "Bombali",
  };
  it("states price, payout steps, basis risk and data sharing in both languages", () => {
    const en = coverDisclosure({ ...base, mode: "SALES" });
    expect(en.text).toContain("Premium: Le 120. The most it can pay you: Le 1,500.");
    expect(en.text).toContain("under 100 mm = Le 450; under 50 mm = Le 1,500");
    expect(en.text).toContain("Nobody inspects your farm");
    expect(en.text).toContain("We give the insurer your name");
    const kri = coverDisclosure({ ...base, mode: "SALES" }, "kri");
    expect(kri.lines).toHaveLength(en.lines.length);
    expect(coverDisclosure({ ...base, mode: "LOAN" }).text).toContain("adds it to your loan");
  });
});
