import "server-only";
import { parseEnv } from "@/lib/env";
import { googleGeocoder, type Geocoder } from "./maps";

/** The geocoder, or null when GOOGLE_MAPS_SERVER_KEY isn't set. */
export function geocoder(): Geocoder | null {
  const key = parseEnv(process.env).GOOGLE_MAPS_SERVER_KEY;
  return key ? googleGeocoder(key) : null;
}

/** The browser key for showing maps, or null when maps are switched off. */
export function mapsBrowserKey(): string | null {
  return parseEnv(process.env).NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY ?? null;
}
