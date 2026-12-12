// Price check (D-051): like a car-sales "fair price" badge. Compares a room's weekly
// rent with similar approved rooms on StudyNest and says where it sits.
//
// How it works, in plain English:
// 1. Similar means the same kind of place (room in a home, granny flat, self-contained)
//    and the same bills setup (bills included or not), because those change rent most.
// 2. Start with the same town. If there aren't at least MIN_COMPARABLES similar rooms
//    there, widen to the same state, then Australia-wide. If there still aren't enough,
//    say so honestly rather than guess.
// 3. Within that group, find the middle price (median) and the middle half (25th to
//    75th percentile). At or below the 25th percentile is a "Good price", up to the
//    75th is "Fair", above it is "Above average".
// 4. Show the features that commonly explain a higher or lower price (private
//    bathroom, furnished, parking) and how common they are in the group, so people
//    can judge for themselves. The badge is guidance, never a valuation.
import { and, eq, isNotNull } from "drizzle-orm";
import type { Database } from "@/db/client";
import { accommodationType, hostProfiles, listings } from "@/db/schema";
import { stateFromPostcode } from "@/lib/au-states";

export const MIN_COMPARABLES = 5;

export type PriceRoom = {
  id: number;
  town: string | null;
  postcode: string | null;
  accommodationType: (typeof accommodationType.enumValues)[number] | null;
  billsIncluded: boolean | null;
  weeklyPriceCents: number | null;
  furnishing: "furnished" | "partly_furnished" | "unfurnished" | null;
  bathroom: "ensuite" | "private" | "shared" | null;
  parking: string | null;
};

export type PriceBand = "good" | "fair" | "high";
export const BAND_LABEL: Record<PriceBand, string> = { good: "Good price", fair: "Fair price", high: "Above average" };

export type PriceCheck =
  | { ok: false; reason: "no_price" | "not_enough"; compared: number }
  | {
      ok: true;
      band: PriceBand;
      area: "town" | "state" | "australia";
      areaName: string;
      compared: number;
      median: number;
      p25: number;
      p75: number;
      min: number;
      max: number;
      /** Percent above (+) or below (-) the median, rounded. */
      vsMedianPct: number;
      /** Share of similar rooms that cost less than this one, 0-100. */
      percentile: number;
      features: { label: string; thisRoom: boolean; sharePct: number }[];
    };

/** Linear-interpolated percentile of sorted numbers (q from 0 to 1). */
export function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return NaN;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return Math.round(sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo));
}

const same = (a: string | null, b: string | null) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

export function priceCheck(room: PriceRoom, pool: PriceRoom[]): PriceCheck {
  const price = room.weeklyPriceCents;
  if (!price || price <= 0) return { ok: false, reason: "no_price", compared: 0 };
  const similar = pool.filter((p) => p.id !== room.id && p.weeklyPriceCents && p.weeklyPriceCents > 0 && p.accommodationType === room.accommodationType && !!p.billsIncluded === !!room.billsIncluded);
  const state = stateFromPostcode(room.postcode);
  const tiers: { area: "town" | "state" | "australia"; areaName: string; rows: PriceRoom[] }[] = [
    { area: "town", areaName: room.town ?? "this town", rows: room.town ? similar.filter((p) => same(p.town, room.town)) : [] },
    { area: "state", areaName: state ?? "this state", rows: state ? similar.filter((p) => stateFromPostcode(p.postcode) === state) : [] },
    { area: "australia", areaName: "Australia", rows: similar },
  ];
  const tier = tiers.find((t) => t.rows.length >= MIN_COMPARABLES);
  if (!tier) return { ok: false, reason: "not_enough", compared: similar.length };

  const prices = tier.rows.map((p) => p.weeklyPriceCents!).sort((a, b) => a - b);
  const median = quantile(prices, 0.5);
  const p25 = quantile(prices, 0.25);
  const p75 = quantile(prices, 0.75);
  const band: PriceBand = price <= p25 ? "good" : price <= p75 ? "fair" : "high";
  const cheaper = prices.filter((p) => p < price).length;
  const share = (f: (p: PriceRoom) => boolean) => Math.round((tier.rows.filter(f).length / tier.rows.length) * 100);
  const ownBath = (p: PriceRoom) => p.bathroom === "ensuite" || p.bathroom === "private";
  const furnished = (p: PriceRoom) => p.furnishing === "furnished";
  const parking = (p: PriceRoom) => !!p.parking && p.parking !== "none";
  return {
    ok: true,
    band,
    area: tier.area,
    areaName: tier.areaName,
    compared: prices.length,
    median,
    p25,
    p75,
    min: prices[0]!,
    max: prices[prices.length - 1]!,
    vsMedianPct: Math.round(((price - median) / median) * 100),
    percentile: Math.round((cheaper / prices.length) * 100),
    features: [
      { label: "Own bathroom (ensuite or private)", thisRoom: ownBath(room), sharePct: share(ownBath) },
      { label: "Fully furnished", thisRoom: furnished(room), sharePct: share(furnished) },
      { label: "Parking", thisRoom: parking(room), sharePct: share(parking) },
    ],
  };
}

/** Approved rooms with a price, for comparing. Small enough to load whole at our size. */
export async function pricePool(db: Database): Promise<PriceRoom[]> {
  return db
    .select({
      id: listings.id,
      town: listings.town,
      postcode: listings.postcode,
      accommodationType: listings.accommodationType,
      billsIncluded: listings.billsIncluded,
      weeklyPriceCents: listings.weeklyPriceCents,
      furnishing: listings.furnishing,
      bathroom: listings.bathroom,
      parking: listings.parking,
    })
    .from(listings)
    .innerJoin(hostProfiles, eq(hostProfiles.userId, listings.hostId))
    .where(and(eq(listings.status, "approved"), eq(hostProfiles.status, "approved"), isNotNull(listings.weeklyPriceCents)))
    .limit(5000);
}
