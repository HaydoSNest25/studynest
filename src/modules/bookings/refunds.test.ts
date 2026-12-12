import { describe, expect, it } from "vitest";
import { allocate, studentCancelQuote, type CancelRules } from "./refunds";

const rules: CancelRules = { coolingOffHours: 48, coolingOffMinDays: 14, earlyDays: 28, lateDays: 7, earlyKeepPercent: 10, midKeepWeeks: 1, lateKeepWeeks: 2 };
// Noon in Sydney on 1 March 2027.
const now = new Date("2027-03-01T01:00:00Z");
const longAgo = new Date("2027-01-01T00:00:00Z");
const quote = (startsOn: string, paidCents: number, bookedAt = longAgo) => studentCancelQuote({ bookedAt, startsOn, weeklyRentCents: 20_000, paidCents }, rules, now);

describe("student cancellation quote (D-072)", () => {
  it("refunds everything in the cooling-off period when move-in is far enough away", () => {
    const q = quote("2027-03-20", 260_000, new Date("2027-02-28T10:00:00Z"));
    expect(q).toMatchObject({ rule: "cooling_off", keepCents: 0, refundCents: 260_000 });
  });

  it("drops the cooling-off period when move-in is close", () => {
    expect(quote("2027-03-10", 260_000, new Date("2027-02-28T10:00:00Z")).rule).toBe("mid");
  });

  it("keeps the lower of 10% or one week 28+ days out", () => {
    expect(quote("2027-04-05", 260_000)).toMatchObject({ rule: "early", keepCents: 20_000, refundCents: 240_000 });
    expect(quote("2027-04-05", 100_000)).toMatchObject({ rule: "early", keepCents: 10_000, refundCents: 90_000 });
  });

  it("keeps one week 7 to 27 days out, two weeks after that", () => {
    expect(quote("2027-03-15", 260_000)).toMatchObject({ rule: "mid", keepCents: 20_000 });
    expect(quote("2027-03-08", 260_000)).toMatchObject({ rule: "mid", keepCents: 20_000 });
    expect(quote("2027-03-07", 260_000)).toMatchObject({ rule: "late", keepCents: 40_000, refundCents: 220_000 });
  });

  it("never keeps more than was paid", () => {
    expect(quote("2027-03-02", 20_000)).toMatchObject({ rule: "late", keepCents: 20_000, refundCents: 0 });
  });
});

describe("allocate", () => {
  const paid = [
    { id: 1, seq: 1, amountCents: 20_000, feeCents: 2_600, refundedCents: 0 },
    { id: 2, seq: 2, amountCents: 20_000, feeCents: 2_600, refundedCents: 5_000 },
  ];
  it("refunds the newest payment first with the fee in proportion", () => {
    expect(allocate(paid, 25_000)).toEqual([
      { chargeId: 2, amountCents: 15_000, feeCents: 1_950 },
      { chargeId: 1, amountCents: 10_000, feeCents: 1_300 },
    ]);
  });
  it("refuses more than is left", () => {
    expect(() => allocate(paid, 36_000)).toThrow("more than was paid");
  });
});
