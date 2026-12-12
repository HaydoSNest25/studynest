// Admin dashboard numbers (admin redesign): what needs attention, how the
// marketplace is doing, and 12-week trends. Read-only and computed on each visit.
import { sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { dashboardCounts } from "@/modules/admin/admin";
import { studentsWithIncomeWaiting } from "@/modules/affordability/affordability";
import { paymentWatch } from "@/modules/bookings/watch";
import { photosToCheck } from "@/modules/hosts/host-photo";
import { messagingCounts } from "@/modules/messaging/messaging";
import { pendingStudentDocuments } from "@/modules/students/verification";

export type Week = { weekStart: string; count: number };

/** Counts per week (Monday starts, Sydney time) for the last 12 weeks, oldest first, including empty weeks. */
async function weekly(db: Database, table: "users" | "bookings" | "applications", column: string): Promise<Week[]> {
  const rows = await db.execute<{ week_start: string; n: number }>(sql`
    with weeks as (
      select generate_series(
        date_trunc('week', (now() at time zone 'Australia/Sydney')) - interval '11 weeks',
        date_trunc('week', (now() at time zone 'Australia/Sydney')),
        interval '1 week') as w
    )
    select to_char(weeks.w, 'YYYY-MM-DD') as week_start,
           (select count(*)::int from ${sql.raw(table)} t
             where (t.${sql.raw(column)} at time zone 'Australia/Sydney') >= weeks.w
               and (t.${sql.raw(column)} at time zone 'Australia/Sydney') < weeks.w + interval '1 week') as n
    from weeks order by weeks.w`);
  return [...rows].map((r) => ({ weekStart: r.week_start, count: Number(r.n) }));
}

export async function trends(db: Database) {
  const [signups, applications, bookings] = await Promise.all([weekly(db, "users", "created_at"), weekly(db, "applications", "created_at"), weekly(db, "bookings", "created_at")]);
  return { signups, applications, bookings };
}

/** Marketplace health: supply, demand, money in the last 30 days. */
export async function marketplace(db: Database) {
  const [r] = [
    ...(await db.execute<Record<string, number>>(sql`
    select
      (select count(*)::int from listings where status = 'approved') as live_listings,
      (select count(*)::int from bookings where status = 'confirmed') as active_bookings,
      (select count(*)::int from bookings where status = 'awaiting_payment') as awaiting_payment,
      (select count(*)::int from applications where status in ('submitted', 'shortlisted', 'offered')) as open_applications,
      (select count(*)::int from booking_issues where status = 'open') as open_problems,
      (select count(*)::int from booking_issues where status = 'open' and category = 'safety') as safety_problems,
      (select coalesce(sum(amount_cents), 0)::int from ledger_entries where kind = 'rent_received' and occurred_on >= (now() at time zone 'Australia/Sydney')::date - 30) as rent_30d,
      (select coalesce(sum(amount_cents), 0)::int from ledger_entries where kind = 'management_fee' and occurred_on >= (now() at time zone 'Australia/Sydney')::date - 30) as fees_30d,
      (select coalesce(sum(amount_cents), 0)::int from fee_invoices where status = 'unpaid') as invoices_unpaid
  `)),
  ];
  const n = (k: string) => Number(r?.[k] ?? 0);
  return {
    liveListings: n("live_listings"),
    activeBookings: n("active_bookings"),
    awaitingPayment: n("awaiting_payment"),
    openApplications: n("open_applications"),
    openProblems: n("open_problems"),
    safetyProblems: n("safety_problems"),
    rent30d: n("rent_30d"),
    fees30d: n("fees_30d"),
    invoicesUnpaid: n("invoices_unpaid"),
  };
}

export type AttentionItem = { key: AttentionKey; label: string; count: number; href: string; urgent?: boolean };
export type AttentionKey = "safety" | "problems" | "watch" | "hosts" | "photos" | "listings" | "spotChecks" | "studentDocs" | "income" | "support" | "reports" | "enquiries" | "deletions" | "errors" | "listingReports" | "listingReportsUrgent" | "careers" | "police" | "bonds";

/**
 * Everything waiting on staff, most urgent first. Feeds the dashboard queue and
 * the sidebar counts, so both always agree.
 */
export async function attention(db: Database, now = new Date()): Promise<AttentionItem[]> {
  const [c, m, photos, docs, income, watch, issues] = await Promise.all([
    dashboardCounts(db),
    messagingCounts(db),
    photosToCheck(db),
    pendingStudentDocuments(db),
    studentsWithIncomeWaiting(db),
    paymentWatch(db, now),
    db.execute<{ open: number; safety: number; spot: number; deletions: number; errors: number; lr: number; lrUrgent: number; jobs: number; police: number; bonds: number }>(sql`
      select count(*)::int as open, (count(*) filter (where category = 'safety'))::int as safety,
        (select count(*)::int from listings where spot_check_pending) as spot,
        (select count(*)::int from deletion_requests where status = 'requested') as deletions,
        (select count(*)::int from error_events where resolved_at is null) as errors,
        (select count(*)::int from listing_reports where status = 'open') as lr,
        (select count(*)::int from listing_reports where status = 'open' and reason in ('unsafe', 'scam', 'discrimination')) as "lrUrgent",
        (select count(*)::int from job_applications where status = 'new') as jobs,
        (select count(*)::int from host_background_checks where provider = 'national_crime_check' and status = 'in_progress' and result_ready_at is not null) as police,
        (select count(*)::int from booking_bonds where status = 'paid_to_host' and lodge_by < current_date) as bonds
      from booking_issues where status = 'open'`),
  ]);
  const i = [...issues][0];
  const safety = Number(i?.safety ?? 0);
  const items: AttentionItem[] = [
    { key: "safety", label: "Safety problems reported", count: safety, href: "/admin/problems", urgent: true },
    { key: "listingReportsUrgent", label: "Rooms reported as unsafe, a scam or discriminatory", count: Number(i?.lrUrgent ?? 0), href: "/admin/listing-reports", urgent: true },
    { key: "problems", label: "Other problems reported", count: Number(i?.open ?? 0) - safety, href: "/admin/problems" },
    { key: "watch", label: "Payments to look into", count: watch.length, href: "/admin/payment-watch" },
    { key: "police", label: "Police check results to record", count: Number(i?.police ?? 0), href: "/admin/hosts#police-results" },
    { key: "bonds", label: "Bonds not lodged in time", count: Number(i?.bonds ?? 0), href: "/admin/bookings" },
    { key: "hosts", label: "Hosts to review", count: c.hostsToReview, href: "/admin/hosts?status=submitted" },
    { key: "photos", label: "Host photos to check", count: photos.length, href: "/admin/hosts?photo=pending" },
    { key: "listings", label: "Rooms to review", count: c.listingsToReview, href: "/admin/listings?status=submitted" },
    { key: "spotChecks", label: "Rooms to spot-check (approved automatically)", count: Number(i?.spot ?? 0), href: "/admin/listings?spot=1" },
    { key: "studentDocs", label: "Student documents to check", count: docs.length, href: "/admin/students" },
    { key: "income", label: "Proof of income to check", count: income.length, href: "/admin/students" },
    { key: "support", label: "Messages to answer", count: m.unreadSupport, href: "/admin/messages?show=unread" },
    { key: "reports", label: "Reported messages", count: m.openReports, href: "/admin/messages/reports" },
    { key: "enquiries", label: "New website enquiries", count: c.newEnquiries, href: "/admin/enquiries?status=new" },
    { key: "careers", label: "New job applications", count: Number(i?.jobs ?? 0), href: "/admin/careers" },
    { key: "deletions", label: "Account deletion requests", count: Number(i?.deletions ?? 0), href: "/admin/deletions" },
    { key: "listingReports", label: "Other rooms reported", count: Number(i?.lr ?? 0) - Number(i?.lrUrgent ?? 0), href: "/admin/listing-reports" },
    { key: "errors", label: "Server errors to look at", count: Number(i?.errors ?? 0), href: "/admin/errors" },
  ];
  return items;
}

/** Sidebar counts per admin page, summed from the attention list. */
export function navCounts(items: AttentionItem[]): Record<string, number> {
  const sum = (...keys: AttentionKey[]) => items.filter((x) => keys.includes(x.key)).reduce((n, x) => n + x.count, 0);
  return {
    "/admin/problems": sum("safety", "problems"),
    "/admin/payment-watch": sum("watch"),
    "/admin/hosts": sum("hosts", "photos", "police"),
    "/admin/listings": sum("listings", "spotChecks"),
    "/admin/students": sum("studentDocs", "income"),
    "/admin/messages": sum("support", "reports"),
    "/admin/enquiries": sum("enquiries"),
    "/admin/deletions": sum("deletions"),
    "/admin/careers": sum("careers"),
    "/admin/errors": sum("errors"),
    "/admin/listing-reports": sum("listingReports", "listingReportsUrgent"),
    "/admin/bookings": sum("bonds"),
  };
}
