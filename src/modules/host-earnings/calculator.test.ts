import { describe, expect, it } from "vitest";
import { estimateEarnings, feeOn, type EarningsInput, type FeeRates } from "./calculator";

const briefing: EarningsInput = {
  bedrooms: 1,
  weeklyPricePerRoom: 25_000,
  occupiedWeeks: 48,
  weeklyUtilities: 0,
  weeklyHousehold: 0,
  setupCosts: 0,
};
const rates: FeeRates = { managementFeeBps: 1300, gstBps: 1000, gst: "inclusive" };

describe("host earnings calculator", () => {
  it("matches the founder briefing example ($250 x 48 weeks at 13%)", () => {
    const r = estimateEarnings(briefing, rates);
    expect(r.annual).toEqual({ gross: 1_200_000, fee: 156_000, payout: 1_044_000 });
    expect(r.weekly).toEqual({ gross: 25_000, fee: 3_250, payout: 21_750 });
    expect(r.monthlyPayout).toBe(87_000);
  });

  it("adds GST on the fee only when the fee is charged plus GST", () => {
    expect(feeOn(1_200_000, { ...rates, gst: "exclusive" })).toBe(171_600);
    expect(feeOn(1_200_000, { ...rates, gst: "unconfirmed" })).toBe(156_000);
  });

  it("always reconciles: fee + payout = gross", () => {
    for (const price of [1, 999, 12_345, 33_333, 49_999]) {
      for (const gst of ["inclusive", "exclusive"] as const) {
        const r = estimateEarnings({ ...briefing, bedrooms: 3, weeklyPricePerRoom: price, occupiedWeeks: 47 }, { ...rates, gst });
        expect(r.annual.fee + r.annual.payout).toBe(r.annual.gross);
        expect(Number.isInteger(r.annual.fee)).toBe(true);
      }
    }
  });

  it("subtracts expenses and can go below zero", () => {
    const r = estimateEarnings(
      { ...briefing, weeklyUtilities: 2_000, weeklyHousehold: 3_000, setupCosts: 1_500_000 },
      rates,
    );
    expect(r.annualExpenses).toBe(5_000 * 48 + 1_500_000);
    expect(r.annualAfterExpenses).toBe(1_044_000 - 1_740_000);
  });

  it("shows what different occupancy would mean", () => {
    const r = estimateEarnings(briefing, rates);
    expect(r.sensitivity.map((s) => s.weeks)).toEqual([36, 40, 44, 48, 52]);
    expect(r.sensitivity.find((s) => s.weeks === 48)!.payout).toBe(r.annual.payout);
  });

  it("rejects impossible inputs", () => {
    expect(() => estimateEarnings({ ...briefing, occupiedWeeks: 53 }, rates)).toThrow(RangeError);
    expect(() => estimateEarnings({ ...briefing, bedrooms: 0 }, rates)).toThrow(RangeError);
    expect(() => estimateEarnings({ ...briefing, weeklyPricePerRoom: 12.5 }, rates)).toThrow(RangeError);
  });
});
