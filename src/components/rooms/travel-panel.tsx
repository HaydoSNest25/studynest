// "Getting there" on a room page (D-053): walking, cycling, public transport and
// driving times to the student's campus, any campus, or (signed-in students) an address
// such as a placement. Shows where each number comes from.
import { Icon, type IconName } from "@/components/app/icons";
import { getDb } from "@/db";
import { approximateArea, type LatLng } from "@/modules/maps/maps";
import { geocoder } from "@/modules/maps/server";
import { enforce, RateLimitError } from "@/modules/security/limits";
import { listCampuses } from "@/modules/students/profile";
import { directionsLink, estimateAll, MODE_LABEL, practical, travelToCampus, type Leg, type Mode } from "@/modules/travel/travel";
import { travelConfig } from "@/modules/travel/server";

const ICON: Record<Mode, IconName> = { walk: "user", bike: "activity", transit: "building", drive: "key" };
const PRACTICAL = { great: "Easy daily trip", ok: "Manageable", long: "Long daily trip" } as const;

function duration(min: number) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return `${h} hr${min % 60 ? ` ${min % 60} min` : ""}`;
}

export async function TravelPanel({
  room,
  defaultCampusId,
  to,
  addr,
  viewerId,
}: {
  room: { id: number; point: LatLng | null; place: string };
  defaultCampusId: number | null;
  to: string | undefined;
  addr: string | undefined;
  viewerId: string | null;
}) {
  if (!room.point) return null;
  const db = getDb();
  const campusList = (await listCampuses(db)).filter((c) => c.latitude != null && c.longitude != null);
  const wanted = to && /^\d+$/.test(to) ? Number(to) : defaultCampusId;
  const address = viewerId && addr ? addr.trim().slice(0, 200) : "";
  let legs: Leg[] | null = null;
  let destination = "";
  let error: string | null = null;

  if (address.length >= 5) {
    const geocode = geocoder();
    try {
      await enforce(db, "travel", viewerId!, (m) => new RateLimitError(m));
      const point = geocode ? await geocode(`${address}, Australia`) : null;
      if (point) {
        legs = estimateAll(room.point, point);
        destination = address;
      } else error = geocode ? "We couldn't find that address. Try adding the town and postcode." : "Address lookups aren't switched on yet. Choose a campus instead.";
    } catch (e) {
      error = e instanceof RateLimitError ? e.message : "We couldn't look that address up just now.";
    }
  }
  const campus = !legs ? (campusList.find((c) => c.id === wanted) ?? null) : null;
  if (campus) {
    legs = await travelToCampus(db, { id: room.id, point: room.point }, { id: campus.id, point: { lat: campus.latitude!, lng: campus.longitude! } }, travelConfig());
    destination = `${campus.institution}, ${campus.name}`;
  }
  const area = approximateArea(room.point);
  const best = legs?.filter((l) => l.minutes !== null && l.mode !== "drive").sort((a, b) => a.minutes! - b.minutes!)[0];
  const anyEstimate = legs?.some((l) => l.source === "estimate");
  const anyGoogle = legs?.some((l) => l.source === "google");

  return (
    <section id="travel" aria-labelledby="travel-title">
      <h2 id="travel-title" className="mb-2 text-xl font-semibold">Getting there</h2>
      <form method="get" action="#travel" className="mb-4 flex flex-wrap items-end gap-2">
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Campus</span>
          <select name="to" defaultValue={campus ? String(campus.id) : ""} className="block w-full max-w-xs rounded-md border border-zinc-300 bg-surface px-3 py-2">
            <option value="">Choose a campus</option>
            {campusList.map((c) => <option key={c.id} value={c.id}>{c.institution}, {c.name} ({c.town})</option>)}
          </select>
        </label>
        {viewerId && (
          <label className="block min-w-56 flex-1">
            <span className="mb-1 block text-sm font-medium">Or an address (placement, work)</span>
            <input name="addr" defaultValue={address} maxLength={200} placeholder="e.g. Wagga Base Hospital, Edward St" className="block w-full rounded-md border border-zinc-300 bg-surface px-3 py-2" />
          </label>
        )}
        <button type="submit" className="rounded-md border border-zinc-300 bg-surface px-4 py-2 font-semibold hover:bg-zinc-50">Show times</button>
      </form>
      {error && <p className="mb-3 text-sm text-red-700" role="alert">{error}</p>}
      {!legs ? (
        <p className="text-sm text-zinc-600">Choose a campus{viewerId ? " or type an address" : ""} to see walking, cycling, public transport and driving times from {room.place}.</p>
      ) : (
        <>
          {best && (
            <p className="mb-3 text-zinc-700">
              To <span className="font-medium">{destination}</span>: {MODE_LABEL[best.mode].toLowerCase()} is the quickest way without a car, about {duration(best.minutes!)} each way
              {" "}({duration(best.minutes! * 10)} a week for 5 days there and back).
            </p>
          )}
          <ul className="grid gap-3 sm:grid-cols-2">
            {legs.map((l) => {
              const p = practical(l);
              return (
                <li key={l.mode} className="rounded-xl bg-surface p-4 ring-1 ring-zinc-200">
                  <div className="flex items-center justify-between gap-2">
                    <p className="flex items-center gap-2 font-medium"><Icon name={ICON[l.mode]} className="size-5 text-brand-700" />{MODE_LABEL[l.mode]}</p>
                    {p && <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${p === "great" ? "bg-emerald-50 text-emerald-900 ring-emerald-200" : p === "ok" ? "bg-brand-50 text-brand-900 ring-brand-200" : "bg-amber-50 text-amber-900 ring-amber-200"}`}>{PRACTICAL[p]}</span>}
                  </div>
                  {l.minutes !== null ? (
                    <p className="mt-2 text-2xl font-bold">
                      {l.source === "estimate" ? "About " : ""}{duration(l.minutes)}
                      {l.km !== null && <span className="text-sm font-normal text-zinc-600"> · {l.km} km</span>}
                    </p>
                  ) : (
                    <p className="mt-2 text-sm text-zinc-700">{l.mode === "transit" ? (l.source === "none" && anyGoogle ? "No public transport route found for a weekday morning." : "Check the timetable for this trip.") : "No route found."}</p>
                  )}
                  <p className="mt-1 text-xs text-zinc-600">
                    {l.source === "google" ? (l.mode === "transit" ? "Google, weekday around 8am" : "Google, typical conditions") : l.source === "estimate" ? "Our estimate" : ""}
                    {" · "}
                    <a href={directionsLink(area, destination, l.mode)} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-700 underline">Open in Google Maps<span className="sr-only"> (new tab)</span></a>
                  </p>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-xs text-zinc-600">
            Measured from the room&apos;s real location, shown rounded so the address stays private.
            {anyEstimate ? " Estimates use the distance by road and typical speeds (walking 4.8 km/h, cycling 15 km/h, driving 45 km/h plus parking)." : ""} Times can vary; check before you rely on them.
          </p>
        </>
      )}
    </section>
  );
}
