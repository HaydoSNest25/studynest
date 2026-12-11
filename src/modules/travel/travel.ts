// Travel times from a room to a campus or placement (D-053).
//
// Two sources, both shown with their source so nobody mistakes a guess for a timetable:
// - Google Routes API (Route Matrix, traffic-unaware "Essentials" requests) when
//   GOOGLE_ROUTES=on. Each room + campus + mode is looked up once and saved, and a hard
//   daily cap (default 300 lookups, so under Google's free 10,000 a month) stops any
//   spend. Approved by Hayden for the free tier only.
// - Our own estimate from the straight-line distance, a road detour factor and typical
//   speeds. Used when Google is off, capped, or has no answer. Public transport can't be
//   estimated honestly without timetables, so we don't guess it.
//
// Privacy: times are worked out on the server from the room's real point, but only
// rounded minutes and distances leave the server, never the point itself.
import { and, count, eq, gte } from "drizzle-orm";
import type { Database } from "@/db/client";
import { travelTimes } from "@/db/schema";
import type { LatLng } from "@/modules/maps/maps";

export const MODES = ["walk", "bike", "transit", "drive"] as const;
export type Mode = (typeof MODES)[number];
export const MODE_LABEL: Record<Mode, string> = { walk: "Walking", bike: "Cycling", transit: "Public transport", drive: "Driving" };

export type Leg = { mode: Mode; minutes: number | null; km: number | null; source: "google" | "estimate" | "none" };

/** Asks Google for one mode. Returns null when there is no route. Throws on errors. */
export type Router = (from: LatLng, to: LatLng, mode: Mode, now: Date) => Promise<{ seconds: number; metres: number } | null>;

const R = 6371;
export function straightKm(a: LatLng, b: LatLng): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Typical speeds and how much longer roads are than a straight line, for regional towns.
const ESTIMATE = {
  walk: { kmh: 4.8, detour: 1.3, extraMin: 0 },
  bike: { kmh: 15, detour: 1.3, extraMin: 1 },
  drive: { kmh: 45, detour: 1.35, extraMin: 3 }, // plus finding a park
} as const;

export function estimateLeg(from: LatLng, to: LatLng, mode: Mode): Leg {
  if (mode === "transit") return { mode, minutes: null, km: null, source: "none" };
  const e = ESTIMATE[mode];
  const km = straightKm(from, to) * e.detour;
  return { mode, minutes: Math.max(1, Math.round((km / e.kmh) * 60 + e.extraMin)), km: Math.round(km * 10) / 10, source: "estimate" };
}

/** A label for how practical the trip is, for the summary line. */
export function practical(leg: Leg): "great" | "ok" | "long" | null {
  if (leg.minutes === null) return null;
  return leg.minutes <= 20 ? "great" : leg.minutes <= 40 ? "ok" : "long";
}

/** Next weekday around 8am Sydney time, for public transport timetables. */
export function nextWeekdayMorning(now: Date): Date {
  const d = new Date(now);
  d.setUTCHours(21, 0, 0, 0); // 21:00 UTC = 8am AEDT / 7am AEST
  if (d <= now) d.setUTCDate(d.getUTCDate() + 1);
  // getUTCDay of 21:00 UTC is the day before in Sydney.
  while ([5, 6].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() + 1);
  return d;
}

const GOOGLE_MODE: Record<Mode, string> = { walk: "WALK", bike: "BICYCLE", transit: "TRANSIT", drive: "DRIVE" };

/** Google Routes API (computeRouteMatrix) for one origin, one destination, one mode. */
export function googleRouter(key: string, fetcher: typeof fetch = fetch): Router {
  return async (from, to, mode, now) => {
    const point = (p: LatLng) => ({ waypoint: { location: { latLng: { latitude: p.lat, longitude: p.lng } } } });
    const body: Record<string, unknown> = { origins: [point(from)], destinations: [point(to)], travelMode: GOOGLE_MODE[mode], regionCode: "AU", units: "METRIC" };
    if (mode === "drive") body.routingPreference = "TRAFFIC_UNAWARE"; // keeps it an Essentials request
    if (mode === "transit") body.departureTime = nextWeekdayMorning(now).toISOString();
    const res = await fetcher("https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": "originIndex,destinationIndex,duration,distanceMeters,condition" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`Routes API failed (${res.status})`);
    const rows = (await res.json()) as { condition?: string; duration?: string; distanceMeters?: number }[];
    const r = rows[0];
    if (!r || r.condition !== "ROUTE_EXISTS" || !r.duration) return null;
    return { seconds: Number.parseInt(r.duration, 10), metres: r.distanceMeters ?? 0 };
  };
}

const originKey = (p: LatLng) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
const fromRow = (mode: Mode, seconds: number | null, metres: number | null): Leg =>
  seconds === null ? { mode, minutes: null, km: null, source: "none" } : { mode, minutes: Math.max(1, Math.round(seconds / 60)), km: metres === null ? null : Math.round(metres / 100) / 10, source: "google" };

/** Google lookups saved in the last 24 hours, for the daily cap. */
export async function lookupsToday(db: Database, now = new Date()) {
  const [r] = await db.select({ n: count() }).from(travelTimes).where(gte(travelTimes.computedAt, new Date(now.getTime() - 86_400_000)));
  return r?.n ?? 0;
}

/**
 * Travel times from a room to a campus, every mode. Uses saved Google results, looks up
 * missing ones while under the daily cap, and fills any gap with an estimate.
 */
export async function travelToCampus(
  db: Database,
  room: { id: number; point: LatLng },
  campus: { id: number; point: LatLng },
  opts: { router: Router | null; dailyCap: number; now?: Date },
): Promise<Leg[]> {
  const now = opts.now ?? new Date();
  const origin = originKey(room.point);
  const saved = await db.select().from(travelTimes).where(and(eq(travelTimes.listingId, room.id), eq(travelTimes.campusId, campus.id)));
  const fresh = new Map(saved.filter((r) => r.origin === origin).map((r) => [r.mode as Mode, r]));
  let budget = opts.router ? opts.dailyCap - (await lookupsToday(db, now)) : 0;
  const legs: Leg[] = [];
  for (const mode of MODES) {
    const hit = fresh.get(mode);
    if (hit) {
      legs.push(hit.seconds === null && mode !== "transit" ? estimateLeg(room.point, campus.point, mode) : fromRow(mode, hit.seconds, hit.metres));
      continue;
    }
    if (opts.router && budget > 0) {
      budget -= 1;
      try {
        const r = await opts.router(room.point, campus.point, mode, now);
        await db
          .insert(travelTimes)
          .values({ listingId: room.id, campusId: campus.id, mode, origin, seconds: r?.seconds ?? null, metres: r?.metres ?? null, computedAt: now })
          .onConflictDoUpdate({ target: [travelTimes.listingId, travelTimes.campusId, travelTimes.mode], set: { origin, seconds: r?.seconds ?? null, metres: r?.metres ?? null, computedAt: now } });
        legs.push(r ? fromRow(mode, r.seconds, r.metres) : mode === "transit" ? fromRow(mode, null, null) : estimateLeg(room.point, campus.point, mode));
        continue;
      } catch {
        budget = 0; // Google unavailable or the API isn't switched on: estimates for the rest.
      }
    }
    legs.push(estimateLeg(room.point, campus.point, mode));
  }
  return legs;
}

/** Estimates only, for an address a student types (not saved, never sent to Google Routes). */
export function estimateAll(from: LatLng, to: LatLng): Leg[] {
  return MODES.map((m) => estimateLeg(from, to, m));
}

/** A Google Maps directions link (free, opens Google's site) from the room's approximate area. */
export function directionsLink(fromArea: LatLng, destination: string, mode: Mode): string {
  const u = new URL("https://www.google.com/maps/dir/");
  u.searchParams.set("api", "1");
  u.searchParams.set("origin", `${fromArea.lat},${fromArea.lng}`);
  u.searchParams.set("destination", destination);
  u.searchParams.set("travelmode", { walk: "walking", bike: "bicycling", transit: "transit", drive: "driving" }[mode]);
  return u.toString();
}
