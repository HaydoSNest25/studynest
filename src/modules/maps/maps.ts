// Google Maps helpers (milestone 16). Geocoding runs on the server only, once per
// address change, so usage stays far inside the free tier. Students never get the
// exact point: approximateArea() snaps it to a ~1 km grid square and draws a circle.
import { and, eq } from "drizzle-orm";
import type { Database } from "@/db/client";
import { listings } from "@/db/schema";

export type LatLng = { lat: number; lng: number };
export type Geocoder = (address: string) => Promise<LatLng | null>;
export class GeocodeError extends Error {}

// Mainland Australia and Tasmania, generously. Anything outside is treated as not found.
const inAustralia = ({ lat, lng }: LatLng) => lat >= -44 && lat <= -9 && lng >= 112 && lng <= 154;

/** The address as one line for geocoding, or null when there isn't enough to find it. */
export function addressLine(l: { streetAddress: string | null; suburb: string | null; town: string | null; postcode: string | null }) {
  if (!l.streetAddress || !(l.suburb || l.town)) return null;
  const place = [l.suburb, l.town].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(", ");
  return `${l.streetAddress}, ${place} NSW ${l.postcode ?? ""}`.replace(/\s+/g, " ").trim() + ", Australia";
}

/** Google Geocoding API client. `fetcher` is injectable for tests. */
export function googleGeocoder(key: string, fetcher: typeof fetch = fetch): Geocoder {
  return async (address) => {
    const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
    url.searchParams.set("address", address);
    url.searchParams.set("components", "country:AU");
    url.searchParams.set("region", "au");
    url.searchParams.set("key", key);
    const res = await fetcher(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new GeocodeError(`Geocoding failed (${res.status})`);
    const body = (await res.json()) as { status: string; results?: { geometry: { location: LatLng } }[] };
    if (body.status === "ZERO_RESULTS") return null;
    // OVER_QUERY_LIMIT means our daily cap is reached: fine, we try again on the next change.
    if (body.status !== "OK") throw new GeocodeError(`Geocoding failed (${body.status})`);
    const point = body.results?.[0]?.geometry.location;
    return point && inAustralia(point) ? { lat: point.lat, lng: point.lng } : null;
  };
}

const GRID = 0.01; // degrees: about 1.1 km north-south, 0.9 km east-west around Wagga
/** The area students may see: the centre of the grid square the home is in, with a radius covering the square. */
export function approximateArea(p: LatLng): LatLng & { radiusMetres: number } {
  const snap = (v: number) => Math.floor(v / GRID) * GRID + GRID / 2;
  return { lat: Number(snap(p.lat).toFixed(4)), lng: Number(snap(p.lng).toFixed(4)), radiusMetres: 900 };
}

/**
 * Put a listing on the map if its address changed since it was last looked up.
 * Never throws for lookup problems: the listing saves either way and we retry on the next save.
 */
export async function updateListingLocation(db: Database, hostId: string, id: number, geocode: Geocoder, now = new Date()) {
  const [l] = await db.select().from(listings).where(and(eq(listings.id, id), eq(listings.hostId, hostId)));
  if (!l) return;
  const line = addressLine(l);
  if (line === l.geocodedAddress) return;
  let point: LatLng | null = null;
  if (line) {
    try {
      point = await geocode(line);
    } catch (error) {
      console.error("Listing not placed on map:", error instanceof Error ? error.message : "lookup failed");
      return;
    }
  }
  await db
    .update(listings)
    .set({ latitude: point?.lat ?? null, longitude: point?.lng ?? null, geocodedAddress: line, geocodedAt: line ? now : null })
    .where(eq(listings.id, id));
}

// ---- Search map pins (D-025) ----

export type Pin = { id: number; lat: number; lng: number; price: number };

/** "id,lat,lng,priceCents;..." with every value checked; anything odd is dropped. */
export function parsePins(raw: string | null): Pin[] {
  if (!raw) return [];
  const out: Pin[] = [];
  for (const part of raw.split(";").slice(0, 100)) {
    const [id, lat, lng, price] = part.split(",").map(Number);
    if (![id, lat, lng, price].every(Number.isFinite)) continue;
    if (!Number.isSafeInteger(id) || id! <= 0 || lat! < -44 || lat! > -9 || lng! < 112 || lng! > 154 || !Number.isSafeInteger(price) || price! <= 0 || price! > 1_000_000) continue;
    out.push({ id: id!, lat: lat!, lng: lng!, price: price! });
  }
  return out;
}


/** Pins for search results: each room at its approximate area, with its weekly price. */
export function pinsFor(rooms: { id: number; latitude: number | null; longitude: number | null; weeklyPriceCents: number | null }[]): string {
  return rooms
    .filter((r) => r.latitude != null && r.longitude != null && r.weeklyPriceCents)
    .slice(0, 100)
    .map((r) => {
      const a = approximateArea({ lat: r.latitude!, lng: r.longitude! });
      return `${r.id},${a.lat},${a.lng},${r.weeklyPriceCents}`;
    })
    .join(";");
}
