// Reference letters (D-059). Once a stay has ended, the student can ask their host for
// a reference. The host writes it (would they host this student again, plus a letter)
// or declines. The student sees it, can print it, and can share a private link; hosts the
// student applies to see written references automatically. Staff can hide one.
import { randomBytes } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { auditLog, bookings, listings, profiles, stayReferences, users } from "@/db/schema";
import { sydneyToday } from "@/modules/ledger/ledger";
import { screenMessage } from "@/modules/messaging/contact-details";
import { StayError } from "./stays";

type Booking = typeof bookings.$inferSelect;

export function stayEnded(b: Pick<Booking, "status" | "endsOn">, today: string) {
  return b.status === "completed" || (b.status === "confirmed" && b.endsOn <= today);
}

export const referenceSchema = z.object({
  bookingId: z.coerce.number().int().positive(),
  wouldHostAgain: z.enum(["yes", "no"], { error: "Say whether you'd host them again." }),
  letter: z.string().trim().min(50, "Write at least 50 characters.").max(2000, "Keep it under 2,000 characters."),
});

export async function requestReference(db: Database, studentId: string, bookingId: number, now = new Date()) {
  const [b] = await db.select().from(bookings).where(eq(bookings.id, bookingId));
  if (!b || b.studentId !== studentId) throw new StayError("That booking isn't there.");
  if (!stayEnded(b, sydneyToday(now))) throw new StayError("You can ask for a reference once your stay has ended.");
  const [existing] = await db.select().from(stayReferences).where(eq(stayReferences.bookingId, bookingId));
  if (existing) throw new StayError(existing.status === "declined" ? "Your host chose not to write a reference for this stay." : "You've already asked for a reference for this stay.");
  const [r] = await db.insert(stayReferences).values({ bookingId, studentId, hostId: b.hostId, requestedAt: now }).returning();
  await db.insert(auditLog).values({ actorUserId: studentId, action: "reference.requested", entityType: "reference", entityId: String(r!.id) });
  return { reference: r!, hostId: b.hostId };
}

export async function writeReference(db: Database, hostId: string, input: z.infer<typeof referenceSchema>, now = new Date()) {
  if (screenMessage(input.letter).masked) throw new StayError("Please leave phone numbers, emails, links, addresses and swearing out of the letter.");
  return db.transaction(async (tx) => {
    const [r] = await tx.select().from(stayReferences).where(eq(stayReferences.bookingId, input.bookingId)).for("update");
    if (!r || r.hostId !== hostId) throw new StayError("There's no reference request for this stay.");
    if (r.status !== "requested") throw new StayError("You've already answered this request.");
    const [done] = await tx
      .update(stayReferences)
      .set({ status: "written", wouldHostAgain: input.wouldHostAgain === "yes", letter: input.letter, shareCode: randomBytes(12).toString("base64url"), answeredAt: now })
      .where(eq(stayReferences.id, r.id))
      .returning();
    await tx.insert(auditLog).values({ actorUserId: hostId, action: "reference.written", entityType: "reference", entityId: String(r.id) });
    return done!;
  });
}

export async function declineReference(db: Database, hostId: string, bookingId: number, now = new Date()) {
  const [r] = await db.select().from(stayReferences).where(eq(stayReferences.bookingId, bookingId));
  if (!r || r.hostId !== hostId) throw new StayError("There's no reference request for this stay.");
  if (r.status !== "requested") throw new StayError("You've already answered this request.");
  await db.update(stayReferences).set({ status: "declined", answeredAt: now }).where(eq(stayReferences.id, r.id));
  await db.insert(auditLog).values({ actorUserId: hostId, action: "reference.declined", entityType: "reference", entityId: String(r.id) });
  return r;
}

export async function referenceForBooking(db: Pick<Database, "select">, bookingId: number) {
  const [r] = await db.select().from(stayReferences).where(eq(stayReferences.bookingId, bookingId));
  return r ?? null;
}

const letterView = {
  id: stayReferences.id,
  wouldHostAgain: stayReferences.wouldHostAgain,
  letter: stayReferences.letter,
  answeredAt: stayReferences.answeredAt,
  shareCode: stayReferences.shareCode,
  startsOn: bookings.startsOn,
  endsOn: bookings.endsOn,
  town: listings.town,
  hostFirstName: profiles.givenName,
  hostName: users.name,
  studentId: stayReferences.studentId,
};

function letters(db: Pick<Database, "select">) {
  return db
    .select(letterView)
    .from(stayReferences)
    .innerJoin(bookings, eq(bookings.id, stayReferences.bookingId))
    .innerJoin(listings, eq(listings.id, bookings.listingId))
    .innerJoin(users, eq(users.id, stayReferences.hostId))
    .leftJoin(profiles, eq(profiles.userId, stayReferences.hostId));
}

/** Written, visible references about a student: for the student and for hosts they apply to. */
export async function referencesForStudent(db: Pick<Database, "select">, studentId: string) {
  return letters(db)
    .where(and(eq(stayReferences.studentId, studentId), eq(stayReferences.status, "written"), isNull(stayReferences.hiddenAt)))
    .orderBy(desc(stayReferences.answeredAt))
    .limit(20);
}

/** A reference opened with its private share link. */
export async function referenceByShareCode(db: Pick<Database, "select">, code: string) {
  if (!/^[A-Za-z0-9_-]{16}$/.test(code)) return null;
  const [r] = await letters(db).where(and(eq(stayReferences.shareCode, code), eq(stayReferences.status, "written"), isNull(stayReferences.hiddenAt)));
  if (!r) return null;
  const [student] = await db.select({ name: users.name, given: profiles.givenName, family: profiles.familyName }).from(users).leftJoin(profiles, eq(profiles.userId, users.id)).where(eq(users.id, r.studentId));
  return { ...r, studentName: [student?.given, student?.family].filter(Boolean).join(" ") || student?.name || "the student" };
}

/** Student turns the share link off (or on again with a new code). */
export async function setReferenceSharing(db: Database, studentId: string, referenceId: number, on: boolean) {
  const [r] = await db.select().from(stayReferences).where(eq(stayReferences.id, referenceId));
  if (!r || r.studentId !== studentId || r.status !== "written") throw new StayError("That reference isn't there.");
  await db.update(stayReferences).set({ shareCode: on ? randomBytes(12).toString("base64url") : null }).where(eq(stayReferences.id, referenceId));
}

/** Staff: recent written references, with hide/unhide. */
export async function recentReferencesForStaff(db: Pick<Database, "select">) {
  return db
    .select({ id: stayReferences.id, letter: stayReferences.letter, wouldHostAgain: stayReferences.wouldHostAgain, answeredAt: stayReferences.answeredAt, hiddenAt: stayReferences.hiddenAt, hostName: users.name, bookingId: stayReferences.bookingId })
    .from(stayReferences)
    .innerJoin(users, eq(users.id, stayReferences.hostId))
    .where(eq(stayReferences.status, "written"))
    .orderBy(desc(stayReferences.answeredAt))
    .limit(50);
}

export async function setReferenceHidden(db: Database, staffId: string, referenceId: number, hide: boolean, now = new Date()) {
  await db.update(stayReferences).set({ hiddenAt: hide ? now : null, hiddenBy: hide ? staffId : null }).where(eq(stayReferences.id, referenceId));
  await db.insert(auditLog).values({ actorUserId: staffId, action: hide ? "reference.hidden" : "reference.unhidden", entityType: "reference", entityId: String(referenceId) });
}
