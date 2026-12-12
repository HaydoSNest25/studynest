// Stays after booking (milestone 24, D-023): ending early with notice, cancelling
// before any money moved, finishing, reviews both ways and problems for staff.
// Refunds are not automated: money sits in the host's own Stripe account, so staff
// sort out any refund with the host case by case (an issue records it).
import { averageAspects, parseAspects } from "./review-aspects";
import { enforce } from "@/modules/security/limits";
import { and, asc, avg, count, desc, eq, gt, inArray, isNull, lte } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { agreements, auditLog, bookingIssues, bookings, listings, profiles, rentCharges, reviews, users } from "@/db/schema";
import type { Role } from "@/modules/auth/roles";
import { sydneyToday } from "@/modules/ledger/ledger";
import { screenMessage } from "@/modules/messaging/contact-details";

export class StayError extends Error {}

type Viewer = { id: string; roles: readonly Role[] };
type Booking = typeof bookings.$inferSelect;
const DAY = 86_400_000;
const isStaff = (roles: readonly Role[]) => roles.includes("staff") || roles.includes("admin");
const addDays = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);

/** Reviews can be written for 30 days after a stay; they show 14 days after it, or once both are in. */
export const REVIEW_WINDOW_DAYS = 30;
export const REVIEW_BLIND_DAYS = 14;

function sideOf(b: Booking, userId: string): "host" | "student" | null {
  return b.hostId === userId ? "host" : b.studentId === userId ? "student" : null;
}

/** Stays whose last night has passed are finished. */
export async function finishStays(db: Database, now = new Date()) {
  await db.update(bookings).set({ status: "completed", updatedAt: now }).where(and(eq(bookings.status, "confirmed"), lte(bookings.endsOn, sydneyToday(now))));
}

// ---- Ending early ----

/** The earliest end date notice given today allows: notice weeks from today, rounded up to a whole week of the stay. */
export function earliestNoticeEnd(b: Pick<Booking, "startsOn" | "endsOn">, noticeWeeks: number, today: string): string {
  return roundUpToWeek(b.startsOn, addDays(today, noticeWeeks * 7));
}
function roundUpToWeek(startsOn: string, day: string) {
  const weeks = Math.max(1, Math.ceil(daysBetween(startsOn, day) / 7));
  return addDays(startsOn, weeks * 7);
}

export const noticeSchema = z.object({
  bookingId: z.coerce.number().int().positive(),
  endsOn: z.iso.date({ error: "Choose the last day of the stay." }),
  confirm: z.literal("on", { error: "Tick the box to confirm." }),
});

/** Either side ends a weekly stay early with the notice in the agreement. Rent is due up to the new end. */
export async function giveNotice(db: Database, userId: string, input: z.infer<typeof noticeSchema>, now = new Date()) {
  return db.transaction(async (tx) => {
    const [row] = await tx.select({ b: bookings, noticeWeeks: agreements.noticeWeeks }).from(bookings).innerJoin(agreements, eq(agreements.id, bookings.agreementId)).where(eq(bookings.id, input.bookingId)).for("update", { of: bookings });
    const side = row ? sideOf(row.b, userId) : null;
    if (!row || !side) throw new StayError("That booking isn't there.");
    const { b } = row;
    if (b.status !== "confirmed") throw new StayError("Notice can only be given on a confirmed stay.");
    if (b.noticeAt) throw new StayError("Notice has already been given on this stay.");
    const today = sydneyToday(now);
    if (b.plan === "upfront" && today < b.startsOn) throw new StayError("This stay hasn't started yet. Use Cancel Booking instead.");
    const earliest = earliestNoticeEnd(b, row.noticeWeeks, today);
    const newEnd = roundUpToWeek(b.startsOn, input.endsOn);
    if (input.endsOn < earliest) throw new StayError(`The agreement needs ${row.noticeWeeks} weeks' notice, so the stay can end on ${earliest} at the earliest.`);
    if (newEnd >= b.endsOn) throw new StayError("That's not earlier than the current end of the stay.");
    const paidTo = await tx.select({ to: rentCharges.periodTo }).from(rentCharges).where(and(eq(rentCharges.bookingId, b.id), eq(rentCharges.status, "paid"))).orderBy(desc(rentCharges.periodTo)).limit(1);
    // Short stays are paid up front: unused weeks are refunded instead (D-072).
    if (b.plan === "weekly" && paidTo[0] && paidTo[0].to > newEnd) throw new StayError(`Rent is already paid up to ${paidTo[0].to}. Choose that date or later.`);
    await tx.update(rentCharges).set({ status: "cancelled" }).where(and(eq(rentCharges.bookingId, b.id), eq(rentCharges.status, "due"), gt(rentCharges.periodTo, newEnd)));
    const [updated] = await tx
      .update(bookings)
      .set({ endsOn: newEnd, weeks: daysBetween(b.startsOn, newEnd) / 7, originalEndsOn: b.endsOn, noticeBy: side, noticeAt: now, updatedAt: now })
      .where(eq(bookings.id, b.id))
      .returning();
    await tx.insert(auditLog).values({ actorUserId: userId, action: "booking.notice_given", entityType: "booking", entityId: String(b.id), details: { from: b.endsOn, to: newEnd } });
    return { booking: updated!, otherId: side === "host" ? b.studentId : b.hostId };
  });
}

/** Either side cancels a booking before any rent was paid. Nothing to refund. */
export async function cancelUnpaid(db: Database, userId: string, bookingId: number, now = new Date()) {
  return db.transaction(async (tx) => {
    const [b] = await tx.select().from(bookings).where(eq(bookings.id, bookingId)).for("update");
    const side = b ? sideOf(b, userId) : null;
    if (!b || !side) throw new StayError("That booking isn't there.");
    if (b.status !== "awaiting_payment") throw new StayError("Only a booking with nothing paid yet can be cancelled here. Report a problem for anything else.");
    const paid = await tx.select({ id: rentCharges.id }).from(rentCharges).where(and(eq(rentCharges.bookingId, b.id), eq(rentCharges.status, "paid"))).limit(1);
    if (paid.length) throw new StayError("Rent has been paid on this booking. Report a problem and our team will help.");
    await tx.update(rentCharges).set({ status: "cancelled" }).where(and(eq(rentCharges.bookingId, b.id), eq(rentCharges.status, "due")));
    await tx.update(bookings).set({ status: "cancelled", cancelledBy: userId, updatedAt: now }).where(eq(bookings.id, b.id));
    await tx.insert(auditLog).values({ actorUserId: userId, action: "booking.cancelled", entityType: "booking", entityId: String(b.id), details: { by: side } });
    return { otherId: side === "host" ? b.studentId : b.hostId };
  });
}

// ---- Reviews ----

/** Whether this person can review this stay now. */
export function reviewOpen(b: Pick<Booking, "status" | "endsOn">, today: string): boolean {
  const ended = b.status === "completed" || (b.status === "confirmed" && b.endsOn <= today);
  return ended && daysBetween(b.endsOn, today) <= REVIEW_WINDOW_DAYS;
}

export const reviewSchema = z.object({
  bookingId: z.coerce.number().int().positive(),
  rating: z.coerce.number({ error: "Choose a rating." }).int().min(1, "Choose a rating.").max(5),
  body: z.string().trim().min(20, "Write at least 20 characters.").max(1000, "Keep it under 1,000 characters."),
});

export async function writeReview(
  db: Database,
  userId: string,
  input: z.infer<typeof reviewSchema>,
  now = new Date(),
  // Detailed ratings straight from the form (aspect_<key> fields); checked once we know which side wrote it.
  rawAspects?: Record<string, unknown>,
) {
  await enforce(db, "review", userId, (m) => new StayError(m), now);
  if (screenMessage(input.body).masked) throw new StayError("Please leave phone numbers, emails, links, addresses and swearing out of reviews.");
  return db.transaction(async (tx) => {
    const [b] = await tx.select().from(bookings).where(eq(bookings.id, input.bookingId)).for("update");
    const side = b ? sideOf(b, userId) : null;
    if (!b || !side) throw new StayError("That booking isn't there.");
    if (!reviewOpen(b, sydneyToday(now))) throw new StayError(`Reviews open when the stay ends, for ${REVIEW_WINDOW_DAYS} days.`);
    const [other] = await tx.select().from(reviews).where(eq(reviews.bookingId, b.id));
    if (other?.authorRole === side) throw new StayError("You've already reviewed this stay.");
    let aspects: Record<string, number> | null = null;
    if (rawAspects) {
      const parsed = parseAspects(side, (name) => rawAspects[name]);
      if (!parsed.ok) throw new StayError(parsed.error);
      aspects = parsed.aspects;
    }
    const blindUntil = new Date(Date.parse(`${b.endsOn}T00:00:00Z`) + REVIEW_BLIND_DAYS * DAY);
    const publishAfter = other ? now : blindUntil;
    const [r] = await tx
      .insert(reviews)
      .values({ bookingId: b.id, authorRole: side, authorId: userId, subjectId: side === "host" ? b.studentId : b.hostId, listingId: b.listingId, rating: input.rating, aspects, body: input.body, publishAfter, createdAt: now })
      .returning();
    // Both are in: show both now.
    if (other && other.publishAfter > now) await tx.update(reviews).set({ publishAfter: now }).where(eq(reviews.id, other.id));
    await tx.insert(auditLog).values({ actorUserId: userId, action: "review.written", entityType: "review", entityId: String(r!.id) });
    return r!;
  });
}

const visible = (now: Date) => and(lte(reviews.publishAfter, now), isNull(reviews.hiddenAt));

/** Students' reviews of a room's host, for the public room page. First name and month only. */
export async function reviewsForListing(db: Database, listingId: number, now = new Date()) {
  const where = and(eq(reviews.listingId, listingId), eq(reviews.authorRole, "student"), visible(now));
  const [summary] = await db.select({ n: count(), avg: avg(reviews.rating) }).from(reviews).where(where);
  const rows = await db
    .select({ id: reviews.id, rating: reviews.rating, body: reviews.body, at: reviews.createdAt, name: profiles.givenName })
    .from(reviews)
    .leftJoin(profiles, eq(profiles.userId, reviews.authorId))
    .where(where)
    .orderBy(desc(reviews.createdAt))
    .limit(20);
  const all = await db.select({ aspects: reviews.aspects }).from(reviews).where(where).limit(500);
  return { count: summary?.n ?? 0, average: summary?.avg ? Math.round(Number(summary.avg) * 10) / 10 : null, rows, aspects: averageAspects(all, "student") };
}

/** Past hosts' reviews of a student, shown to a host the student has applied to. */
export async function reviewsAboutStudent(db: Database, studentId: string, now = new Date()) {
  return db
    .select({ id: reviews.id, rating: reviews.rating, aspects: reviews.aspects, body: reviews.body, at: reviews.createdAt })
    .from(reviews)
    .where(and(eq(reviews.subjectId, studentId), eq(reviews.authorRole, "host"), visible(now)))
    .orderBy(desc(reviews.createdAt))
    .limit(10);
}

export async function reviewsForBooking(db: Database, bookingId: number) {
  return db.select().from(reviews).where(eq(reviews.bookingId, bookingId)).orderBy(asc(reviews.createdAt));
}

export async function recentReviewsForStaff(db: Database) {
  return db
    .select({ r: reviews, author: users.name, title: listings.title })
    .from(reviews)
    .innerJoin(users, eq(users.id, reviews.authorId))
    .innerJoin(listings, eq(listings.id, reviews.listingId))
    .orderBy(desc(reviews.createdAt))
    .limit(100);
}

export const hideSchema = z.object({
  reviewId: z.coerce.number().int().positive(),
  reason: z.string().trim().min(5, "Say which rule it breaks.").max(300),
});

export async function hideReview(db: Database, staff: Viewer, input: z.infer<typeof hideSchema>, now = new Date()) {
  if (!isStaff(staff.roles)) throw new StayError("Only the team can do that.");
  const [r] = await db.update(reviews).set({ hiddenAt: now, hiddenBy: staff.id, hiddenReason: input.reason }).where(and(eq(reviews.id, input.reviewId), isNull(reviews.hiddenAt))).returning({ id: reviews.id });
  if (!r) throw new StayError("That review is already hidden.");
  await db.insert(auditLog).values({ actorUserId: staff.id, action: "review.hidden", entityType: "review", entityId: String(r.id), details: { reason: input.reason } });
}

// ---- Problems ----

export const ISSUE_LABEL = {
  payment: "Rent or payments",
  condition: "The room or home isn't as listed",
  behaviour: "How someone is behaving",
  safety: "Safety",
  other: "Something else",
} as const;

export const issueSchema = z.object({
  bookingId: z.coerce.number().int().positive(),
  category: z.enum(["payment", "condition", "behaviour", "safety", "other"], { error: "Choose what it's about." }),
  description: z.string().trim().min(20, "Tell us a bit more (at least 20 characters).").max(2000),
});

export async function raiseIssue(db: Database, userId: string, input: z.infer<typeof issueSchema>, now = new Date()) {
  await enforce(db, "problem", userId, (m) => new StayError(m), now);
  const [b] = await db.select().from(bookings).where(eq(bookings.id, input.bookingId));
  if (!b || !sideOf(b, userId)) throw new StayError("That booking isn't there.");
  const [row] = await db.insert(bookingIssues).values({ bookingId: b.id, raisedBy: userId, category: input.category, description: input.description, createdAt: now }).returning();
  await db.insert(auditLog).values({ actorUserId: userId, action: "booking.issue_raised", entityType: "booking_issue", entityId: String(row!.id), details: { category: input.category } });
  return row!;
}

/** Problems on a booking, for its host, student or staff. Each side sees the ones they raised; staff see all. */
export async function issuesForBooking(db: Database, viewer: Viewer, bookingId: number) {
  const rows = await db.select().from(bookingIssues).where(eq(bookingIssues.bookingId, bookingId)).orderBy(desc(bookingIssues.createdAt));
  return isStaff(viewer.roles) ? rows : rows.filter((r) => r.raisedBy === viewer.id);
}

export async function listIssuesForStaff(db: Database) {
  const rows = await db
    .select({ i: bookingIssues, raisedBy: users.name, account: users.accountNumber, title: listings.title, hostId: bookings.hostId })
    .from(bookingIssues)
    .innerJoin(bookings, eq(bookings.id, bookingIssues.bookingId))
    .innerJoin(listings, eq(listings.id, bookings.listingId))
    .innerJoin(users, eq(users.id, bookingIssues.raisedBy))
    .orderBy(asc(bookingIssues.status), desc(bookingIssues.createdAt))
    .limit(200);
  return rows.map((r) => ({ ...r, side: r.i.raisedBy === r.hostId ? "Host" : "Student" }));
}

export const resolveSchema = z.object({
  issueId: z.coerce.number().int().positive(),
  resolution: z.string().trim().min(5, "Say what was done.").max(1000),
});

export async function resolveIssue(db: Database, staff: Viewer, input: z.infer<typeof resolveSchema>, now = new Date()) {
  if (!isStaff(staff.roles)) throw new StayError("Only the team can do that.");
  const [r] = await db
    .update(bookingIssues)
    .set({ status: "resolved", resolution: input.resolution, resolvedBy: staff.id, resolvedAt: now })
    .where(and(eq(bookingIssues.id, input.issueId), eq(bookingIssues.status, "open")))
    .returning();
  if (!r) throw new StayError("That problem is already resolved.");
  await db.insert(auditLog).values({ actorUserId: staff.id, action: "booking.issue_resolved", entityType: "booking_issue", entityId: String(r.id) });
  return r;
}

export async function openIssueCount(db: Database) {
  const [r] = await db.select({ n: count() }).from(bookingIssues).where(inArray(bookingIssues.status, ["open"]));
  return r?.n ?? 0;
}
