// A Google map in a same-origin frame (see src/app/maps/area): the approximate
// area students see, plus the exact point when `exact` is given (staff only).
import { MapConsent } from "./map-consent";

type LatLng = { lat: number; lng: number };

export function AreaMap({
  area,
  exact,
  label,
}: {
  area: LatLng & { radiusMetres: number };
  exact?: LatLng;
  label: string;
}) {
  const q = new URLSearchParams({
    lat: String(area.lat),
    lng: String(area.lng),
    r: String(area.radiusMetres),
  });
  if (exact) {
    q.set("elat", String(exact.lat));
    q.set("elng", String(exact.lng));
  }
  return (
    <MapConsent compact>
      <iframe
        src={`/maps/area?${q}`}
        title={label}
        loading="lazy"
        referrerPolicy="strict-origin-when-cross-origin"
        className="h-64 w-full rounded-xl border-0 bg-zinc-100 sm:h-72"
      />
    </MapConsent>
  );
}
