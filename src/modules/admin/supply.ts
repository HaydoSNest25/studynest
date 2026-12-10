// Hosts and rooms by town, for deciding where to recruit next. Towns are typed
// by hosts, so they're grouped ignoring case and spaces and shown with the most
// common spelling (ties go to the capitalised one, whatever the database locale).
import { sql } from "drizzle-orm";
import type { Database } from "@/db/client";

export type TownSupply = {
  town: string;
  hostsInProgress: number; // signed up, still filling in or asked for changes
  hostsToReview: number;
  hostsApproved: number;
  listingsLive: number;
  placesLive: number;
  listingsInReview: number;
  medianWeeklyCents: number | null; // across live listings, per student place
};

export async function supplyByTown(db: Database): Promise<TownSupply[]> {
  const rows = await db.execute<{
    town: string;
    hosts_in_progress: number;
    hosts_to_review: number;
    hosts_approved: number;
    listings_live: number;
    places_live: number;
    listings_in_review: number;
    median_weekly_cents: number | null;
  }>(sql`
    with hosts as (
      select lower(trim(town)) as k, mode() within group (order by trim(town) collate "C") as town,
        count(*) filter (where status in ('draft', 'changes_requested'))::int as hosts_in_progress,
        count(*) filter (where status = 'submitted')::int as hosts_to_review,
        count(*) filter (where status = 'approved')::int as hosts_approved
      from host_profiles where coalesce(trim(town), '') <> '' group by 1
    ),
    rooms as (
      select lower(trim(town)) as k, mode() within group (order by trim(town) collate "C") as town,
        count(*) filter (where status = 'approved')::int as listings_live,
        coalesce(sum(student_places) filter (where status = 'approved'), 0)::int as places_live,
        count(*) filter (where status = 'submitted')::int as listings_in_review,
        (percentile_cont(0.5) within group (order by weekly_price_cents) filter (where status = 'approved'))::int as median_weekly_cents
      from listings where coalesce(trim(town), '') <> '' group by 1
    )
    select coalesce(h.town, r.town) as town,
      coalesce(h.hosts_in_progress, 0) as hosts_in_progress,
      coalesce(h.hosts_to_review, 0) as hosts_to_review,
      coalesce(h.hosts_approved, 0) as hosts_approved,
      coalesce(r.listings_live, 0) as listings_live,
      coalesce(r.places_live, 0) as places_live,
      coalesce(r.listings_in_review, 0) as listings_in_review,
      r.median_weekly_cents
    from hosts h full outer join rooms r on r.k = h.k
    order by places_live desc, hosts_approved desc, town asc
    limit 200
  `);
  return [...rows].map((r) => ({
    town: r.town,
    hostsInProgress: Number(r.hosts_in_progress),
    hostsToReview: Number(r.hosts_to_review),
    hostsApproved: Number(r.hosts_approved),
    listingsLive: Number(r.listings_live),
    placesLive: Number(r.places_live),
    listingsInReview: Number(r.listings_in_review),
    medianWeeklyCents: r.median_weekly_cents == null ? null : Number(r.median_weekly_cents),
  }));
}
