import Link from "next/link";
import { Suspense } from "react";
import { getDb } from "@/db";
import { formatAud } from "@/lib/money";
import { AU_STATES, STATE_NAME, type AuState } from "@/lib/au-states";
import {
  areaAnalytics,
  byState,
  campusAnalytics,
  filterAreas,
  GAP_LABEL,
  sortAreas,
  supplyTrends,
  type AreaSort,
  type GapStatus,
} from "@/modules/admin/supply-analytics";
import { requireStaff } from "@/modules/auth/server";
import { mapsBrowserKey } from "@/modules/maps/server";
import { BrandLoader } from "@/components/brand-loader";
import { AdminPage } from "../ui";
import { WeeklyBars } from "../bar-chart";

export default function SupplyPage({ searchParams }: PageProps<"/admin/supply">) {
  return (
    <AdminPage title="Supply and demand">
      <Suspense fallback={<BrandLoader />}>
        <Report searchParams={searchParams} />
      </Suspense>
    </AdminPage>
  );
}

const th = "px-3 py-2.5 text-left text-xs font-semibold tracking-wide text-zinc-500 uppercase";
const td = "px-3 py-2.5 tabular-nums";
const input = "rounded-lg border border-zinc-300 bg-surface px-3 py-2 text-sm outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600";
const STATUSES: GapStatus[] = ["shortage", "tight", "balanced", "surplus", "no_demand"];
const SORTS: { value: AreaSort; label: string }[] = [
  { value: "gap", label: "Biggest gap" },
  { value: "students", label: "Most students" },
  { value: "places", label: "Most places" },
  { value: "town", label: "Town A to Z" },
];
// Same colours as the map. Always shown with a text label, never colour alone.
const DOT: Record<GapStatus, string> = {
  shortage: "bg-red-700",
  tight: "bg-amber-600",
  balanced: "bg-brand-600",
  surplus: "bg-blue-600",
  no_demand: "bg-zinc-500",
};
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

function Status({ s }: { s: GapStatus }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span aria-hidden className={`size-2.5 rounded-full ${DOT[s]}`} />
      {GAP_LABEL[s]}
    </span>
  );
}

function Tile({ label, value, note }: { label: string; value: string | number; note?: string }) {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm">
      <dt className="text-sm text-zinc-600">{label}</dt>
      <dd className="mt-1 font-display text-3xl font-bold tabular-nums">{value}</dd>
      {note && <dd className="mt-1 text-xs text-zinc-500">{note}</dd>}
    </div>
  );
}

async function Report({ searchParams }: Pick<PageProps<"/admin/supply">, "searchParams">) {
  await requireStaff("campuses");
  const sp = await searchParams;
  const rawState = one(sp.state);
  const state = rawState === "Unknown" || (rawState && (AU_STATES as readonly string[]).includes(rawState)) ? (rawState as AuState | "Unknown") : undefined;
  const rawStatus = one(sp.status);
  const status = rawStatus && (STATUSES as string[]).includes(rawStatus) ? (rawStatus as GapStatus) : undefined;
  const q = one(sp.q)?.slice(0, 60);
  const sort = (SORTS.find((s) => s.value === one(sp.sort))?.value ?? "gap") as AreaSort;

  const db = getDb();
  const [all, campuses, trends] = await Promise.all([areaAnalytics(db), campusAnalytics(db), supplyTrends(db)]);
  const inState = filterAreas(all, { state });
  const rows = sortAreas(filterAreas(inState, { q, status }), sort);
  const states = byState(all);
  const campusRows = campuses.filter((c) => !state || (c.state ?? "Unknown") === state).sort((a, b) => b.gap - a.gap);
  const total = inState.reduce(
    (t, r) => ({ students: t.students + r.studentsLooking, places: t.places + r.placesLive, hosts: t.hosts + r.hostsApproved, pipeline: t.pipeline + r.hostsPipeline, apps: t.apps + r.applications90d }),
    { students: 0, places: 0, hosts: 0, pipeline: 0, apps: 0 },
  );
  const shortages = sortAreas(inState.filter((r) => r.gap > 0), "gap").slice(0, 8);
  const maxGap = Math.max(1, ...shortages.map((r) => r.gap));
  const mapsOn = !!mapsBrowserKey();
  const where = state ? (state === "Unknown" ? "towns without a postcode yet" : STATE_NAME[state]) : "Australia";
  const exportQuery = state ? `&state=${encodeURIComponent(state)}` : "";

  return (
    <>
      <p className="mb-6 max-w-3xl text-zinc-600">
        Where students want to live compared with live rooms, to decide where to recruit hosts next. &ldquo;Students looking&rdquo; are
        student profiles naming that town, without a current booking. Towns are grouped as people typed them, ignoring capitals and spaces.
      </p>

      <form className="mb-6 flex flex-wrap items-end gap-3 rounded-2xl border border-zinc-200 bg-surface p-4" role="search" aria-label="Filter supply">
        <label className="text-sm">
          <span className="mb-1 block font-medium">State</span>
          <select name="state" defaultValue={state ?? ""} className={input}>
            <option value="">All of Australia</option>
            {AU_STATES.map((s) => <option key={s} value={s}>{STATE_NAME[s]}</option>)}
            <option value="Unknown">No postcode yet</option>
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">Town</span>
          <input name="q" defaultValue={q ?? ""} placeholder="e.g. Wagga" className={input} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">Status</span>
          <select name="status" defaultValue={status ?? ""} className={input}>
            <option value="">Any</option>
            {STATUSES.map((s) => <option key={s} value={s}>{GAP_LABEL[s]}</option>)}
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">Sort towns by</span>
          <select name="sort" defaultValue={sort} className={input}>
            {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </label>
        <button type="submit" className="rounded-full bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-hover">Apply</button>
        {(state || q || status || sort !== "gap") && <Link href="/admin/supply" className="py-2 text-sm text-brand-700 underline">Clear</Link>}
        <span className="flex-1" />
        <a href={`/admin/supply/export?view=towns${exportQuery}`} className="rounded-full px-4 py-2 text-sm font-medium text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">Download towns (CSV)</a>
        <a href={`/admin/supply/export?view=campuses${exportQuery}`} className="rounded-full px-4 py-2 text-sm font-medium text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">Download campuses (CSV)</a>
      </form>

      <h2 className="mb-3 text-lg font-semibold">{where}</h2>
      <dl className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Tile label="Students looking" value={total.students} />
        <Tile label="Student places live" value={total.places} />
        <Tile label="Gap" value={total.students - total.places > 0 ? `${total.students - total.places} short` : "Covered"} note="Students looking minus places live" />
        <Tile label="Approved hosts" value={total.hosts} note={`${total.pipeline} more signing up or in review`} />
        <Tile label="Applications" value={total.apps} note="Last 90 days" />
      </dl>

      <section aria-labelledby="map-title" className="mb-8">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="map-title" className="text-lg font-semibold">Heat map</h2>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-zinc-700" aria-label="Map key">
            {STATUSES.map((s) => <li key={s}><Status s={s} /></li>)}
            <li className="text-zinc-500">Bigger circle = more students, places and hosts</li>
          </ul>
        </div>
        {mapsOn ? (
          <iframe
            src={`/maps/supply${state && state !== "Unknown" ? `?state=${state}` : ""}`}
            title={`Map of supply and demand by town, ${where}`}
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
            className="h-[28rem] w-full rounded-2xl border border-zinc-200 bg-zinc-100"
          />
        ) : (
          <p className="rounded-2xl border border-dashed border-zinc-300 p-8 text-center text-zinc-600">
            The map appears once the Google Maps browser key is set. The tables below have the same numbers.
          </p>
        )}
        <p className="mt-2 text-xs text-zinc-500">Click a circle for its numbers. Towns without rooms or a campus have no map point yet, but are in the tables.</p>
      </section>

      <div className="mb-8 grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="gaps-title" className="rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm">
          <h2 id="gaps-title" className="mb-1 text-lg font-semibold">Where we need hosts most</h2>
          <p className="mb-4 text-sm text-zinc-600">Students looking minus places live, top 8 towns.</p>
          {shortages.length === 0 ? (
            <p className="text-sm text-zinc-600">No town has more students looking than places right now.</p>
          ) : (
            <ol className="space-y-2.5">
              {shortages.map((r) => (
                <li key={r.key} className="grid grid-cols-[8rem_1fr_3rem] items-center gap-3 text-sm">
                  <span className="truncate font-medium" title={r.town}>{r.town}</span>
                  <span className="h-3 rounded-r-full bg-red-700/80" style={{ width: `${Math.max(4, (r.gap / maxGap) * 100)}%` }} aria-hidden />
                  <span className="text-right font-semibold tabular-nums">{r.gap}<span className="sr-only"> more students than places</span></span>
                </li>
              ))}
            </ol>
          )}
        </section>

        {!state && (
          <section aria-labelledby="states-title" className="rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm">
            <h2 id="states-title" className="mb-4 text-lg font-semibold">By state</h2>
            {states.length === 0 ? (
              <p className="text-sm text-zinc-600">Nothing yet.</p>
            ) : (
              <table className="w-full text-sm">
                <caption className="sr-only">Supply and demand by state</caption>
                <thead>
                  <tr className="border-b border-zinc-200">
                    <th scope="col" className={th}>State</th>
                    <th scope="col" className={th}>Students</th>
                    <th scope="col" className={th}>Places</th>
                    <th scope="col" className={th}>Hosts</th>
                    <th scope="col" className={th}>Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {states.map((s) => (
                    <tr key={s.state}>
                      <th scope="row" className="px-3 py-2.5 text-left font-medium">
                        <Link href={`/admin/supply?state=${s.state}`} className="text-brand-700 underline">{s.state === "Unknown" ? "No postcode yet" : s.state}</Link>
                      </th>
                      <td className={td}>{s.studentsLooking}</td>
                      <td className={td}>{s.placesLive}</td>
                      <td className={td}>{s.hostsApproved}</td>
                      <td className="px-3 py-2.5"><Status s={s.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        )}
      </div>

      <section aria-labelledby="growth-title" className="mb-8">
        <h2 id="growth-title" className="mb-3 text-lg font-semibold">Growth across Australia</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <WeeklyBars title="Hosts approved" weeks={trends.hostsApproved} unit="hosts" />
          <WeeklyBars title="Rooms gone live" weeks={trends.roomsLive} unit="rooms" />
          <WeeklyBars title="Student profiles started" weeks={trends.studentsJoined} unit="students" />
        </div>
      </section>

      <section aria-labelledby="towns-title" className="mb-8">
        <h2 id="towns-title" className="mb-3 text-lg font-semibold">Towns ({rows.length})</h2>
        {rows.length === 0 ? (
          <p className="rounded-xl border border-dashed border-zinc-300 p-8 text-center text-zinc-600">No towns match.</p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-surface">
            <table className="min-w-full divide-y divide-zinc-200 text-sm">
              <caption className="sr-only">Supply and demand by town</caption>
              <thead className="bg-zinc-50">
                <tr>
                  <th scope="col" className={th}>Town</th>
                  <th scope="col" className={th}>State</th>
                  <th scope="col" className={th}>Status</th>
                  <th scope="col" className={th}>Students looking</th>
                  <th scope="col" className={th}>Places live</th>
                  <th scope="col" className={th}>Gap</th>
                  <th scope="col" className={th}>Median price</th>
                  <th scope="col" className={th}>Median budget</th>
                  <th scope="col" className={th}>Approved hosts</th>
                  <th scope="col" className={th}>Hosts in pipeline</th>
                  <th scope="col" className={th}>Rooms to review</th>
                  <th scope="col" className={th}>Applications (90 days)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {rows.slice(0, 300).map((r) => (
                  <tr key={r.key}>
                    <th scope="row" className="px-3 py-2.5 text-left font-medium">{r.town}</th>
                    <td className={td}>{r.state ?? "—"}</td>
                    <td className="px-3 py-2.5"><Status s={r.status} /></td>
                    <td className={td}>{r.studentsLooking}</td>
                    <td className={`${td} font-semibold`}>{r.placesLive}</td>
                    <td className={`${td} ${r.gap > 0 ? "font-semibold text-red-800" : ""}`}>{r.gap > 0 ? `+${r.gap}` : r.gap}</td>
                    <td className={td}>{r.medianWeeklyCents == null ? "—" : formatAud(r.medianWeeklyCents)}</td>
                    <td className={td}>{r.medianBudgetCents == null ? "—" : formatAud(r.medianBudgetCents)}</td>
                    <td className={td}>{r.hostsApproved}</td>
                    <td className={td}>{r.hostsPipeline}</td>
                    <td className={td}>{r.roomsInReview}</td>
                    <td className={td}>{r.applications90d}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="campus-title">
        <h2 id="campus-title" className="mb-1 text-lg font-semibold">Campuses ({campusRows.length})</h2>
        <p className="mb-3 text-sm text-zinc-600">Students who chose each campus, against live places within 10 km in a straight line.</p>
        {campusRows.length === 0 ? (
          <p className="rounded-xl border border-dashed border-zinc-300 p-8 text-center text-zinc-600">
            No campuses yet. <Link href="/admin/campuses" className="text-brand-700 underline">Add campuses</Link>
          </p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-surface">
            <table className="min-w-full divide-y divide-zinc-200 text-sm">
              <caption className="sr-only">Supply and demand by campus</caption>
              <thead className="bg-zinc-50">
                <tr>
                  <th scope="col" className={th}>Campus</th>
                  <th scope="col" className={th}>Town</th>
                  <th scope="col" className={th}>Status</th>
                  <th scope="col" className={th}>Students</th>
                  <th scope="col" className={th}>Places within 10 km</th>
                  <th scope="col" className={th}>Gap</th>
                  <th scope="col" className={th}>Median price nearby</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {campusRows.map((c) => (
                  <tr key={c.id}>
                    <th scope="row" className="px-3 py-2.5 text-left font-medium">{c.institution}, {c.name}</th>
                    <td className={td}>{c.town}{c.state ? `, ${c.state}` : ""}</td>
                    <td className="px-3 py-2.5"><Status s={c.status} /></td>
                    <td className={td}>{c.studentsChoosing}</td>
                    <td className={`${td} font-semibold`}>{c.placesWithin10km}</td>
                    <td className={`${td} ${c.gap > 0 ? "font-semibold text-red-800" : ""}`}>{c.gap > 0 ? `+${c.gap}` : c.gap}</td>
                    <td className={td}>{c.medianWeeklyCentsNearby == null ? "—" : formatAud(c.medianWeeklyCentsNearby)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
