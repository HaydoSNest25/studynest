// Deleting an account on request (D-034).
//
// What goes: name, email, phone, password and sign-in methods, profiles, photos, uploaded
// documents and check records, saved rooms, bank and payout details, rooms with no bookings,
// and applications that never became a booking.
// What stays (the law or fairness needs it), linked to a closed account named "Deleted user":
// bookings, rent and fee records, receipts and invoices, signed agreements, reviews, problem
// reports, messages (the other person's conversation history) and the audit log. Those are
// kept for 7 years for tax and disputes.
import { and, eq, inArray, isNotNull, notInArray, or, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import {
  accounts,
  affordabilityAssessments,
  agreements,
  applications,
  auditLog,
  bookings,
  conversationReads,
  deletionRequests,
  hostBackgroundChecks,
  hostIdentitySessions,
  hostPaymentDetails,
  hostPayoutAccounts,
  hostProfiles,
  identityChecks,
  incomeDocuments,
  listingPhotos,
  listings,
  phoneVerifications,
  profiles,
  propertyProofs,
  savedListings,
  stayReferences,
  sessions,
  studentProfiles,
  studentVerifications,
  twoFactors,
  userRoles,
  users, staffPhotos } from "@/db/schema";
import type { Role } from "@/modules/auth/roles";
import type { PhotoStore } from "@/modules/photos/store";

export class DeletionError extends Error {}

const isStaff = (roles: readonly Role[]) => roles.includes("staff") || roles.includes("admin");

export async function openRequestFor(db: Database, userId: string) {
  const [r] = await db
    .select()
    .from(deletionRequests)
    .where(and(eq(deletionRequests.userId, userId), eq(deletionRequests.status, "requested")));
  return r ?? null;
}

export async function requestDeletion(db: Database, userId: string, reason: string, now = new Date()) {
  const text = reason.trim().slice(0, 1000) || null;
  return db.transaction(async (tx) => {
    const [u] = await tx.select({ accountNumber: users.accountNumber, status: users.status }).from(users).where(eq(users.id, userId)).for("update");
    if (!u || u.status === "closed") throw new DeletionError("This account is already closed.");
    const [open] = await tx.select({ id: deletionRequests.id }).from(deletionRequests).where(and(eq(deletionRequests.userId, userId), eq(deletionRequests.status, "requested")));
    if (open) throw new DeletionError("You've already asked for this account to be deleted.");
    const [r] = await tx.insert(deletionRequests).values({ userId, accountNumber: u.accountNumber, reason: text, requestedAt: now }).returning();
    await tx.insert(auditLog).values({ actorUserId: userId, action: "account.deletion_requested", entityType: "user", entityId: userId });
    return r!;
  });
}

export async function cancelDeletion(db: Database, userId: string, now = new Date()) {
  await db.transaction(async (tx) => {
    const done = await tx
      .update(deletionRequests)
      .set({ status: "cancelled", decidedAt: now })
      .where(and(eq(deletionRequests.userId, userId), eq(deletionRequests.status, "requested")))
      .returning({ id: deletionRequests.id });
    if (!done.length) throw new DeletionError("There's no deletion request to cancel.");
    await tx.insert(auditLog).values({ actorUserId: userId, action: "account.deletion_cancelled", entityType: "user", entityId: userId });
  });
}

/** Reasons the account can't be deleted yet, in plain English. Empty means it can go. */
export async function deletionBlockers(db: Database, userId: string): Promise<string[]> {
  const out: string[] = [];
  const roles = (await db.select({ role: userRoles.role }).from(userRoles).where(eq(userRoles.userId, userId))).map((r) => r.role);
  if (isStaff(roles)) out.push("This is a staff account. Remove the staff or admin role first.");
  const [active] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(bookings)
    .where(and(or(eq(bookings.hostId, userId), eq(bookings.studentId, userId)), inArray(bookings.status, ["awaiting_payment", "confirmed"])));
  if (active && active.n > 0) out.push(`${active.n} booking${active.n === 1 ? " is" : "s are"} still open. They need to finish or be cancelled first.`);
  return out;
}

/** Open requests for the team, oldest first, with what blocks each. */
export async function openDeletionRequests(db: Database) {
  const rows = await db
    .select({ r: deletionRequests, name: users.name, email: users.email })
    .from(deletionRequests)
    .leftJoin(users, eq(users.id, deletionRequests.userId))
    .where(eq(deletionRequests.status, "requested"))
    .orderBy(deletionRequests.requestedAt);
  return Promise.all(rows.map(async (row) => ({ ...row, blockers: row.r.userId ? await deletionBlockers(db, row.r.userId) : [] })));
}

export type DeletionResult = { email: string; name: string; files: number };

/**
 * Staff carry out a request. Returns the person's former email and name (to send the
 * goodbye email) and how many stored files were removed.
 */
export async function completeDeletion(
  db: Database,
  store: PhotoStore | null,
  staff: { id: string; roles: readonly Role[] },
  requestId: number,
  now = new Date(),
): Promise<DeletionResult> {
  if (!isStaff(staff.roles)) throw new DeletionError("Only the team can do that.");
  const [req] = await db.select().from(deletionRequests).where(eq(deletionRequests.id, requestId));
  if (!req || req.status !== "requested" || !req.userId) throw new DeletionError("That request isn't open any more.");
  const userId = req.userId;
  if (userId === staff.id) throw new DeletionError("Someone else must delete your own account.");
  const blockers = await deletionBlockers(db, userId);
  if (blockers.length) throw new DeletionError(blockers.join(" "));

  const result = await db.transaction(async (tx) => {
    const [u] = await tx.select({ email: users.email, name: users.name }).from(users).where(eq(users.id, userId)).for("update");
    if (!u) throw new DeletionError("That account no longer exists.");

    // Stored files to remove once the database change is saved.
    const keys: string[] = [];
    const push = (rows: { key: string | null }[]) => rows.forEach((r) => r.key && keys.push(r.key));
    push(await tx.select({ key: hostProfiles.photoKey }).from(hostProfiles).where(eq(hostProfiles.userId, userId)));
    push(await tx.select({ key: studentProfiles.photoKey }).from(studentProfiles).where(eq(studentProfiles.userId, userId)));
    push(await tx.select({ key: staffPhotos.photoKey }).from(staffPhotos).where(eq(staffPhotos.userId, userId)));
    push(await tx.select({ key: listingPhotos.storageKey }).from(listingPhotos).innerJoin(listings, eq(listings.id, listingPhotos.listingId)).where(eq(listings.hostId, userId)));
    push(await tx.select({ key: propertyProofs.storageKey }).from(propertyProofs).where(and(eq(propertyProofs.hostId, userId), isNotNull(propertyProofs.storageKey))));
    push(await tx.select({ key: incomeDocuments.storageKey }).from(incomeDocuments).where(and(eq(incomeDocuments.studentId, userId), isNotNull(incomeDocuments.storageKey))));
    push(await tx.select({ key: studentVerifications.storageKey }).from(studentVerifications).where(and(eq(studentVerifications.userId, userId), isNotNull(studentVerifications.storageKey))));

    // Rooms and applications that never became a booking go completely.
    const bookedListings = tx.select({ id: bookings.listingId }).from(bookings);
    const bookedApplications = tx.select({ id: agreements.applicationId }).from(agreements).innerJoin(bookings, eq(bookings.agreementId, agreements.id));
    await tx.delete(listings).where(and(eq(listings.hostId, userId), notInArray(listings.id, bookedListings)));
    await tx.delete(applications).where(and(eq(applications.studentId, userId), notInArray(applications.id, bookedApplications)));
    // Rooms with booking history stay as records, without photos and off the site.
    const kept = tx.select({ id: listings.id }).from(listings).where(eq(listings.hostId, userId));
    await tx.delete(listingPhotos).where(inArray(listingPhotos.listingId, kept));
    await tx.update(listings).set({ status: "archived", streetAddress: null, updatedAt: now }).where(eq(listings.hostId, userId));

    // Reference letters stay as records, but their share links stop working (D-059).
    await tx.update(stayReferences).set({ shareCode: null }).where(eq(stayReferences.studentId, userId));

    // Personal details, checks, documents and sign-in methods.
    for (const [table, column] of [
      [sessions, sessions.userId],
      [accounts, accounts.userId],
      [twoFactors, twoFactors.userId],
      [phoneVerifications, phoneVerifications.userId],
      [userRoles, userRoles.userId],
      [profiles, profiles.userId],
      [studentProfiles, studentProfiles.userId],
      [savedListings, savedListings.userId],
      [hostPaymentDetails, hostPaymentDetails.hostId],
      [hostPayoutAccounts, hostPayoutAccounts.userId],
      [hostIdentitySessions, hostIdentitySessions.userId],
      [identityChecks, identityChecks.userId],
      [studentVerifications, studentVerifications.userId],
      [incomeDocuments, incomeDocuments.studentId],
      [affordabilityAssessments, affordabilityAssessments.studentId],
      [propertyProofs, propertyProofs.hostId],
      [hostBackgroundChecks, hostBackgroundChecks.hostId],
      [hostProfiles, hostProfiles.userId],
      [conversationReads, conversationReads.userId],
    ] as const) {
      await tx.delete(table).where(eq(column, userId));
    }

    await tx
      .update(users)
      .set({
        name: "Deleted user",
        email: `deleted-${userId}@deleted.invalid`,
        emailVerified: false,
        image: null,
        status: "closed",
        twoFactorEnabled: false,
        mfaEmail: false,
        mfaSms: false,
        phoneNumber: null,
        phoneVerifiedAt: null,
        updatedAt: now,
      })
      .where(eq(users.id, userId));
    await tx.update(deletionRequests).set({ status: "completed", decidedAt: now, decidedBy: staff.id }).where(eq(deletionRequests.id, requestId));
    await tx.insert(auditLog).values({ actorUserId: staff.id, action: "account.deleted", entityType: "user", entityId: userId, details: { files: keys.length } });
    return { email: u.email, name: u.name, keys };
  });

  let removed = 0;
  if (store) {
    for (const key of result.keys) {
      await store.remove(key).then(() => removed++, () => {});
    }
  }
  return { email: result.email, name: result.name, files: removed };
}

/** Staff can't delete yet (for example a legal hold); the person is told why. */
export async function refuseDeletion(db: Database, staff: { id: string; roles: readonly Role[] }, requestId: number, note: string, now = new Date()) {
  if (!isStaff(staff.roles)) throw new DeletionError("Only the team can do that.");
  const text = note.trim();
  if (text.length < 10) throw new DeletionError("Explain why in a sentence, so the person knows what to do.");
  return db.transaction(async (tx) => {
    const [r] = await tx
      .update(deletionRequests)
      .set({ status: "refused", decidedAt: now, decidedBy: staff.id, note: text.slice(0, 1000) })
      .where(and(eq(deletionRequests.id, requestId), eq(deletionRequests.status, "requested")))
      .returning();
    if (!r) throw new DeletionError("That request isn't open any more.");
    await tx.insert(auditLog).values({ actorUserId: staff.id, action: "account.deletion_refused", entityType: "user", entityId: r.userId ?? "" });
    return r;
  });
}
