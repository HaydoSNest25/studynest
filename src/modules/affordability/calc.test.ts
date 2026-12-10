import { describe, expect, it } from "vitest";
import { toWeeklyCents, verdict, work } from "./calc";

describe("affordability working", () => {
  it("converts every frequency to weekly cents", () => {
    expect(toWeeklyCents(50000, "weekly")).toBe(50000);
    expect(toWeeklyCents(80001, "fortnightly")).toBe(40001); // rounds half up
    expect(toWeeklyCents(260000, "monthly")).toBe(60000); // $2,600 a month x 12 / 52
    expect(toWeeklyCents(2600000, "yearly")).toBe(50000);
  });

  it("adds income lines and applies the percentage rule", () => {
    const w = work(
      [
        { category: "wages", amountCents: 30000, frequency: "weekly" },
        { category: "centrelink", amountCents: 70000, frequency: "fortnightly" },
      ],
      0,
      0,
      50,
    );
    expect(w.weeklyIncomeCents).toBe(65000);
    expect(w.maxWeeklyRentCents).toBe(32500);
    expect(verdict(w, 32500, 40)).toMatchObject({ covered: true, byIncome: true, rentPercent: 50 });
    expect(verdict(w, 32600, 40)).toMatchObject({ covered: false, byIncome: false, rentPercent: 50 });
  });

  it("counts savings and a family guarantee when they cover the whole stay", () => {
    const w = work([], 600000, 400000, 50);
    expect(verdict(w, 25000, 40)).toMatchObject({ covered: true, bySupport: true, weeksCovered: 40, stayCostCents: 1000000, rentPercent: null });
    expect(verdict(w, 25000, 41)).toMatchObject({ covered: false, bySupport: false, weeksCovered: 40 });
  });

  it("never treats no money as covered", () => {
    expect(verdict(work([], 0, 0, 50), 20000, 10).covered).toBe(false);
  });
});
