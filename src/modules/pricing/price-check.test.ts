import { describe, expect, it } from "vitest";
import { priceCheck, quantile, type PriceRoom } from "./price-check";

const base: PriceRoom = { id: 0, town: "Wagga Wagga", postcode: "2650", accommodationType: "room_in_home", billsIncluded: true, weeklyPriceCents: 25000, furnishing: "furnished", bathroom: "shared", parking: "none" };
const pool = (prices: number[], over: Partial<PriceRoom> = {}) => prices.map((p, i) => ({ ...base, id: 100 + i, weeklyPriceCents: p, ...over }));

describe("quantile", () => {
  it("interpolates", () => {
    expect(quantile([100, 200, 300, 400, 500], 0.5)).toBe(300);
    expect(quantile([100, 200, 300, 400], 0.25)).toBe(175);
  });
});

describe("priceCheck", () => {
  const town = pool([20000, 22000, 24000, 26000, 28000, 30000]);
  it("bands against the same town", () => {
    expect(priceCheck({ ...base, weeklyPriceCents: 21000 }, town)).toMatchObject({ ok: true, band: "good", area: "town", compared: 6 });
    expect(priceCheck({ ...base, weeklyPriceCents: 25000 }, town)).toMatchObject({ band: "fair", vsMedianPct: 0, percentile: 50 });
    expect(priceCheck({ ...base, weeklyPriceCents: 32000 }, town)).toMatchObject({ band: "high", vsMedianPct: 28, percentile: 100 });
  });
  it("ignores itself, other types and different bills setups", () => {
    const mixed = [...pool([20000, 21000, 22000, 23000]), ...pool([90000, 90000], { accommodationType: "granny_flat" }), ...pool([90000], { billsIncluded: false }), { ...base, id: 0 }];
    expect(priceCheck(base, mixed)).toMatchObject({ ok: false, reason: "not_enough", compared: 4 });
  });
  it("widens to the state, then Australia", () => {
    const state = pool([20000, 21000, 22000, 23000, 24000], { town: "Albury", postcode: "2640" });
    expect(priceCheck(base, state)).toMatchObject({ ok: true, area: "state", areaName: "NSW" });
    const vic = pool([20000, 21000, 22000, 23000, 24000], { town: "Ballarat", postcode: "3350" });
    expect(priceCheck(base, vic)).toMatchObject({ ok: true, area: "australia" });
  });
  it("needs a price", () => {
    expect(priceCheck({ ...base, weeklyPriceCents: null }, town)).toMatchObject({ ok: false, reason: "no_price" });
  });
  it("shows how common key features are", () => {
    const r = priceCheck({ ...base, bathroom: "ensuite" }, [...town.slice(0, 3), ...pool([25000, 26000, 27000], { bathroom: "private" })]);
    if (!r.ok) throw new Error("expected a result");
    expect(r.features[0]).toEqual({ label: "Own bathroom (ensuite or private)", thisRoom: true, sharePct: 50 });
  });
});
