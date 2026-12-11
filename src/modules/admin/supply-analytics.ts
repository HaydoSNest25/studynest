// Supply and demand analytics (Hayden, 11 Dec 2026): where hosts and rooms are, where
// students want to live, and the gap between them, by state, town and campus. Used by
// Admin > Supply by town (heat map, charts, tables) and its CSV export.
// Only counts and town-level averages leave this file: no names, addresses or exact homes.
import { sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { AU_STATES, stateFromPostcode, type AuState } from "@/lib/au-states";
import type { Week } from "./analytics";

export type GapStatus = "shortage" | "tight" | "balanced" | "surplus" | "no_demand";

export type AreaRow = {
  key: string;
  town: string;
  state: AuState | null;
  /** Town centre for the map: the average of its rooms or campuses, rounded to about 1 km. */
  lat: number | null;
  lng: number | null;
  hostsApproved: number;
  hostsPipeline: number;
  roomsLive: number;
  placesLive: number;
  roomsInReview: number;
  medianWeeklyCents: number | null;
  studentsLooking: number;
  medianBudgetCents: number | null;
  applications90d: number;
  campuses: number;
  /** Students looking minus places live. Positive = not enough rooms. */
  gap: number;
  status: GapStatus;
};

/** How a town is doing: students per live place. */
export function gapStatus(students: number, places: number): GapStatus {
  if (students === 0) return places === 0 ? "no_demand" : "surplus";
  if (places === 0) return "shortage";
  const ratio = students / places;
  if (ratio >= 2) return "shortage";
  if (ratio > 1.1) return "tight";
  if (ratio >= 0.6) return "balanced";
  return "surplus";
}

export const GAP_LABEL: Record<GapStatus, string> = {
  shortage: "Not enough rooms",
  tight: "Tight",
  balanced: "Balanced",
  surplus: "More rooms than students",
  no_demand: "No activity",
};

const round = (v: number | null) => (v == null ? null : Math.round(v * 100) / 100);

export async function areaAnalytics(db: Database): Promise<AreaRow[]> {
  const rows = await db.execute<{
    k: string;
    town: string;
    postcode: string | null;
    lat: number | null;
    lng: number | null;
    hosts_approved: number;
    hosts_pipeline: number;
    rooms_live: number;
    places_live: number;
    rooms_in_review: number;
    median_weekly_cents: number | null;
    students_looking: number;
    median_budget_cents: number | null;
    applications_90d: number;
    campuses: number;
  }>(sql`
    with h as (
      select lower(trim(town)) as k, mode() within group (order by trim(town) collate "C") as town,
        mode() within group (order by postcode) as postcode,
        count(*) filter (where status = 'approved')::int as hosts_approved,
        count(*) filter (where status in ('draft', 'changes_requested', 'submitted'))::int as hosts_pipeline
      from host_profiles where coalesce(trim(town), '') <> '' group by 1
    ),
    l as (
      select lower(trim(town)) as k, mode() within group (order by trim(town) collate "C") as town,
        mode() within group (order by postcode) as postcode,
        avg(latitude) as lat, avg(longitude) as lng,
        count(*) filter (where status = 'approved')::int as rooms_live,
        coalesce(sum(student_places) filter (where status = 'approved'), 0)::int as places_live,
        count(*) filter (where status = 'submitted')::int as rooms_in_review,
        (percentile_cont(0.5) within group (order by weekly_price_cents) filter (where status = 'approved'))::int as median_weekly_cents
      from listings where coalesce(trim(town), '') <> '' group by 1
    ),
    s as (
      select lower(trim(sp.preferred_town)) as k, mode() within group (order by trim(sp.preferred_town) collate "C") as town,
        count(*)::int as students_looking,
        (percentile_cont(0.5) within group (order by sp.budget_max_cents))::int as median_budget_cents
      from student_profiles sp
      join users u on u.id = sp.user_id and u.status = 'active'
      where coalesce(trim(sp.preferred_town), '') <> ''
        and not exists (select 1 from bookings b where b.student_id = sp.user_id and b.status in ('awaiting_payment', 'confirmed'))
      group by 1
    ),
    a as (
      select lower(trim(li.town)) as k, count(*)::int as applications_90d
      from applications ap join listings li on li.id = ap.listing_id
      where ap.created_at >= now() - interval '90 days' and coalesce(trim(li.town), '') <> ''
      group by 1
    ),
    c as (
      select lower(trim(town)) as k, mode() within group (order by trim(town) collate "C") as town,
        avg(latitude) as lat, avg(longitude) as lng, count(*)::int as campuses
      from campuses where active group by 1
    ),
    keys as (select k from h union select k from l union select k from s union select k from c)
    select keys.k,
      coalesce(l.town, h.town, c.town, s.town) as town,
      coalesce(l.postcode, h.postcode) as postcode,
      coalesce(l.lat, c.lat) as lat, coalesce(l.lng, c.lng) as lng,
      coalesce(h.hosts_approved, 0) as hosts_approved, coalesce(h.hosts_pipeline, 0) as hosts_pipeline,
      coalesce(l.rooms_live, 0) as rooms_live, coalesce(l.places_live, 0) as places_live,
      coalesce(l.rooms_in_review, 0) as rooms_in_review, l.median_weekly_cents,
      coalesce(s.students_looking, 0) as students_looking, s.median_budget_cents,
      coalesce(a.applications_90d, 0) as applications_90d, coalesce(c.campuses, 0) as campuses
    from keys
    left join h on h.k = keys.k left join l on l.k = keys.k left join s on s.k = keys.k
    left join a on a.k = keys.k left join c on c.k = keys.k
    limit 1000
  `);
  return [...rows].map((r) => {
    const students = Number(r.students_looking);
    const places = Number(r.places_live);
    return {
      key: r.k,
      town: r.town,
      state: stateFromPostcode(r.postcode),
      lat: round(r.lat == null ? null : Number(r.lat)),
      lng: round(r.lng == null ? null : Number(r.lng)),
      hostsApproved: Number(r.hosts_approved),
      hostsPipeline: Number(r.hosts_pipeline),
      roomsLive: Number(r.rooms_live),
      placesLive: places,
      roomsInReview: Number(r.rooms_in_review),
      medianWeeklyCents: r.median_weekly_cents == null ? null : Number(r.median_weekly_cents),
      studentsLooking: students,
      medianBudgetCents: r.median_budget_cents == null ? null : Number(r.median_budget_cents),
      applications90d: Number(r.applications_90d),
      campuses: Number(r.campuses),
      gap: students - places,
      status: gapStatus(students, places),
    };
  });
}

export type CampusRow = {
  id: number;
  name: string;
  institution: string;
  town: string;
  state: AuState | null;
  studentsChoosing: number;
  placesWithin10km: number;
  medianWeeklyCentsNearby: number | null;
  gap: number;
  status: GapStatus;
};

/** Per campus: students who chose it, and live places within 10 km (straight line). */
export async function campusAnalytics(db: Database): Promise<CampusRow[]> {
  const rows = await db.execute<{
    id: number;
    name: string;
    institution: string;
    town: string;
    postcode: string | null;
    students: number;
    places: number;
    median: number | null;
  }>(sql`
    select c.id, c.name, c.institution, c.town,
      (select mode() within group (order by l.postcode) from listings l where lower(trim(l.town)) = lower(trim(c.town))) as postcode,
      (select count(*)::int from student_profiles sp join users u on u.id = sp.user_id and u.status = 'active'
        where sp.campus_id = c.id
          and not exists (select 1 from bookings b where b.student_id = sp.user_id and b.status in ('awaiting_payment', 'confirmed'))) as students,
      coalesce((select sum(l.student_places)::int from listings l
        where l.status = 'approved' and l.latitude is not null and c.latitude is not null
          and 6371 * 2 * asin(sqrt(power(sin(radians(l.latitude - c.latitude) / 2), 2)
            + cos(radians(c.latitude)) * cos(radians(l.latitude)) * power(sin(radians(l.longitude - c.longitude) / 2), 2))) <= 10), 0) as places,
      (select (percentile_cont(0.5) within group (order by l.weekly_price_cents))::int from listings l
        where l.status = 'approved' and l.latitude is not null and c.latitude is not null
          and 6371 * 2 * asin(sqrt(power(sin(radians(l.latitude - c.latitude) / 2), 2)
            + cos(radians(c.latitude)) * cos(radians(l.latitude)) * power(sin(radians(l.longitude - c.longitude) / 2), 2))) <= 10) as median
    from campuses c where c.active
    order by c.institution, c.name
  `);
  return [...rows].map((r) => {
    const students = Number(r.students);
    const places = Number(r.places);
    return {
      id: Number(r.id),
      name: r.name,
      institution: r.institution,
      town: r.town,
      state: stateFromPostcode(r.postcode),
      studentsChoosing: students,
      placesWithin10km: places,
      medianWeeklyCentsNearby: r.median == null ? null : Number(r.median),
      gap: students - places,
      status: gapStatus(students, places),
    };
  });
}

export type StateRow = { state: AuState | "Unknown"; hostsApproved: number; placesLive: number; studentsLooking: number; towns: number; gap: number; status: GapStatus };

/** Areas added up by state, biggest first. Towns we can't place (no postcode yet) go under "Unknown". */
export function byState(rows: AreaRow[]): StateRow[] {
  const map = new Map<StateRow["state"], StateRow>();
  for (const r of rows) {
    const s = r.state ?? "Unknown";
    const t = map.get(s) ?? { state: s, hostsApproved: 0, placesLive: 0, studentsLooking: 0, towns: 0, gap: 0, status: "no_demand" as GapStatus };
    t.hostsApproved += r.hostsApproved;
    t.placesLive += r.placesLive;
    t.studentsLooking += r.studentsLooking;
    t.towns += 1;
    map.set(s, t);
  }
  const order = [...AU_STATES, "Unknown"];
  return [...map.values()]
    .map((t) => ({ ...t, gap: t.studentsLooking - t.placesLive, status: gapStatus(t.studentsLooking, t.placesLive) }))
    .sort((a, b) => b.placesLive + b.studentsLooking - (a.placesLive + a.studentsLooking) || order.indexOf(a.state) - order.indexOf(b.state));
}

export type AreaFilter = { state?: AuState | "Unknown"; q?: string; status?: GapStatus };

export function filterAreas(rows: AreaRow[], f: AreaFilter): AreaRow[] {
  const q = f.q?.trim().toLowerCase();
  return rows.filter(
    (r) =>
      (!f.state || (r.state ?? "Unknown") === f.state) &&
      (!q || r.town.toLowerCase().includes(q)) &&
      (!f.status || r.status === f.status),
  );
}

export type AreaSort = "gap" | "places" | "students" | "town";
export function sortAreas(rows: AreaRow[], sort: AreaSort = "gap"): AreaRow[] {
  const by: Record<AreaSort, (a: AreaRow, b: AreaRow) => number> = {
    gap: (a, b) => b.gap - a.gap || b.studentsLooking - a.studentsLooking,
    places: (a, b) => b.placesLive - a.placesLive,
    students: (a, b) => b.studentsLooking - a.studentsLooking,
    town: (a, b) => a.town.localeCompare(b.town, "en-AU"),
  };
  return [...rows].sort((a, b) => by[sort](a, b) || a.town.localeCompare(b.town, "en-AU"));
}

/** Weekly growth for the last 12 weeks (Sydney weeks, oldest first). */
export async function supplyTrends(db: Database): Promise<{ hostsApproved: Week[]; roomsLive: Week[]; studentsJoined: Week[] }> {
  const series = async (from: string, column: string, where: string): Promise<Week[]> => {
    const rows = await db.execute<{ week_start: string; n: number }>(sql`
      with weeks as (
        select generate_series(date_trunc('week', (now() at time zone 'Australia/Sydney')) - interval '11 weeks',
          date_trunc('week', (now() at time zone 'Australia/Sydney')), interval '1 week') as w
      )
      select to_char(weeks.w, 'YYYY-MM-DD') as week_start,
        (select count(*)::int from ${sql.raw(from)} t where ${sql.raw(where)}
          and (${sql.raw(column)} at time zone 'Australia/Sydney') >= weeks.w
          and (${sql.raw(column)} at time zone 'Australia/Sydney') < weeks.w + interval '1 week') as n
      from weeks order by weeks.w`);
    return [...rows].map((r) => ({ weekStart: r.week_start, count: Number(r.n) }));
  };
  const [hostsApproved, roomsLive, studentsJoined] = await Promise.all([
    series("host_profiles", "t.reviewed_at", "t.status = 'approved'"),
    series("listings", "coalesce(t.auto_approved_at, t.reviewed_at)", "t.status = 'approved'"),
    series("student_profiles", "t.created_at", "true"),
  ]);
  return { hostsApproved, roomsLive, studentsJoined };
}
