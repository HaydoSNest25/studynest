// Reports about a room (D-041). Anyone signed in can flag a listing; staff review it
// at Admin > Listing reports. The host is never told who reported. One open report
// per person per room.
import { and, desc, eq, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { auditLog, listingReportReason, listingReports, listings } from "@/db/schema";
import { REPORT_REASON_LABELS } from "@/components/rooms/report-reasons";

export type ReportReason = (typeof listingReportReason.enumValues)[number];

export const REPORT_REASONS: Record<ReportReason, string> = REPORT_REASON_LABELS;

export class ReportError extends Error {}

export async function reportListing(db: Database, input: { listingId: number; reporterId: string; reason: string; details?: string | null }) {
  if (!(listingReportReason.enumValues as readonly string[]).includes(input.reason)) throw new ReportError("Choose what's wrong.");
  const details = input.details?.trim() || null;
  if (details && details.length > 1000) throw new ReportError("Keep the details under 1,000 characters.");
  if (input.reason === "other" && !details) throw new ReportError("Tell us a little about what's wrong.");
  const [l] = await db.select({ id: listings.id, hostId: listings.hostId }).from(listings).where(eq(listings.id, input.listingId));
  if (!l) throw new ReportError("That room isn't there any more.");
  if (l.hostId === input.reporterId) throw new ReportError("You can't report your own room. Edit it instead.");
  const [row] = await db
    .insert(listingReports)
    .values({ listingId: input.listingId, reporterId: input.reporterId, reason: input.reason as ReportReason, details })
    .onConflictDoNothing()
    .returning({ id: listingReports.id });
  return { created: !!row };
}

export async function openListingReports(db: Database) {
  return db
    .select({ report: listingReports, title: listings.title, town: listings.town, status: listings.status, hostId: listings.hostId })
    .from(listingReports)
    .innerJoin(listings, eq(listings.id, listingReports.listingId))
    .where(eq(listingReports.status, "open"))
    .orderBy(
      // Safety first, then oldest first.
      sql`case ${listingReports.reason} when 'unsafe' then 0 when 'scam' then 1 when 'discrimination' then 2 else 3 end`,
      listingReports.createdAt,
    );
}

export async function recentClosedReports(db: Database) {
  return db
    .select({ report: listingReports, title: listings.title })
    .from(listingReports)
    .innerJoin(listings, eq(listings.id, listingReports.listingId))
    .where(sql`${listingReports.status} <> 'open'`)
    .orderBy(desc(listingReports.reviewedAt))
    .limit(20);
}

export async function countOpenReports(db: Database) {
  const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(listingReports).where(eq(listingReports.status, "open"));
  return row?.n ?? 0;
}

/** Staff close a report: "actioned" (something was done) or "dismissed", with what happened. */
export async function closeListingReport(db: Database, input: { id: number; by: string; status: "actioned" | "dismissed"; outcome: string; now?: Date }) {
  const outcome = input.outcome.trim();
  if (!outcome) throw new ReportError("Say what you did or why it's dismissed.");
  if (outcome.length > 1000) throw new ReportError("Keep it under 1,000 characters.");
  await db.transaction(async (tx) => {
    const [r] = await tx
      .update(listingReports)
      .set({ status: input.status, outcome, reviewedBy: input.by, reviewedAt: input.now ?? new Date() })
      .where(and(eq(listingReports.id, input.id), eq(listingReports.status, "open")))
      .returning({ listingId: listingReports.listingId });
    if (!r) throw new ReportError("That report was already handled.");
    await tx.insert(auditLog).values({ actorUserId: input.by, action: `listing_report.${input.status}`, entityType: "listing", entityId: String(r.listingId), details: { reportId: input.id } });
  });
}
