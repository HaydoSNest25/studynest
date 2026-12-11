// "Download my data": everything StudyNest holds about a person that they can be
// given (Australian Privacy Principle 12). Internal security records (audit log,
// sessions, password hashes, authenticator secrets) and storage keys are left out.
import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import {
  conversations,
  hostBackgroundChecks,
  hostIdentitySessions,
  hostPayoutAccounts,
  hostProfiles,
  identityChecks,
  ledgerEntries,
  listingPhotos,
  listings,
  messages,
  profiles,
  propertyProofs,
  studentProfiles,
  userRoles,
  users,
} from "@/db/schema";

function omit<T extends object, K extends keyof T>(obj: T, keys: K[]): Omit<T, K> {
  const copy = { ...obj };
  for (const k of keys) delete copy[k];
  return copy;
}

export async function personalDataExport(db: Database, userId: string, now = new Date()) {
  const [user] = await db
    .select({ name: users.name, email: users.email, emailVerified: users.emailVerified, createdAt: users.createdAt, twoFactorEnabled: users.twoFactorEnabled })
    .from(users)
    .where(eq(users.id, userId));
  if (!user) return null;
  const [roles, [profile], [host], myListings, checks, [idCheck], [payout], ids, convos, money, proofs, [student]] = await Promise.all([
    db.select({ role: userRoles.role, grantedAt: userRoles.grantedAt }).from(userRoles).where(eq(userRoles.userId, userId)),
    db.select({ givenName: profiles.givenName, familyName: profiles.familyName, phone: profiles.phone, gender: profiles.gender, genderDescribed: profiles.genderDescribed, pronouns: profiles.pronouns }).from(profiles).where(eq(profiles.userId, userId)),
    db.select().from(hostProfiles).where(eq(hostProfiles.userId, userId)),
    db.select().from(listings).where(eq(listings.hostId, userId)).orderBy(asc(listings.id)),
    db
      .select({ name: hostBackgroundChecks.subjectName, isHost: hostBackgroundChecks.subjectIsHost, status: hostBackgroundChecks.status, checkedOn: hostBackgroundChecks.checkedOn, expiresOn: hostBackgroundChecks.expiresOn })
      .from(hostBackgroundChecks)
      .where(eq(hostBackgroundChecks.hostId, userId)),
    db
      .select({ status: hostIdentitySessions.status, nameMatches: hostIdentitySessions.nameMatches, adult: hostIdentitySessions.adult, checkedAt: hostIdentitySessions.checkedAt })
      .from(hostIdentitySessions)
      .where(eq(hostIdentitySessions.userId, userId)),
    db
      .select({ chargesEnabled: hostPayoutAccounts.chargesEnabled, payoutsEnabled: hostPayoutAccounts.payoutsEnabled, createdAt: hostPayoutAccounts.createdAt })
      .from(hostPayoutAccounts)
      .where(eq(hostPayoutAccounts.userId, userId)),
    db.select({ method: identityChecks.method, documentType: identityChecks.documentType, checkedAt: identityChecks.checkedAt }).from(identityChecks).where(eq(identityChecks.userId, userId)),
    db.select().from(conversations).where(or(eq(conversations.hostId, userId), eq(conversations.studentId, userId))).orderBy(asc(conversations.id)),
    db
      .select({
        documentNumber: ledgerEntries.documentNumber,
        kind: ledgerEntries.kind,
        date: ledgerEntries.occurredOn,
        amountCents: ledgerEntries.amountCents,
        gstCents: ledgerEntries.gstCents,
        description: ledgerEntries.description,
        paymentMethod: ledgerEntries.paymentMethod,
      })
      .from(ledgerEntries)
      .where(eq(ledgerEntries.hostId, userId))
      .orderBy(asc(ledgerEntries.id)),
    // Files are deleted once checked (D-016); a waiting file is ours to check, not part of this download.
    db
      .select({ documentType: propertyProofs.documentType, status: propertyProofs.status, uploadedAt: propertyProofs.uploadedAt, reviewedAt: propertyProofs.reviewedAt, note: propertyProofs.reviewNote, fileDeletedAt: propertyProofs.fileDeletedAt })
      .from(propertyProofs)
      .where(eq(propertyProofs.hostId, userId))
      .orderBy(asc(propertyProofs.id)),
    db.select().from(studentProfiles).where(eq(studentProfiles.userId, userId)),
  ]);
  const listingIds = myListings.map((l) => l.id);
  const photoCounts = listingIds.length
    ? await db.select({ listingId: listingPhotos.listingId }).from(listingPhotos).where(inArray(listingPhotos.listingId, listingIds))
    : [];
  const convoIds = convos.map((c) => c.id);
  const msgs = convoIds.length
    ? await db
        .select({ conversationId: messages.conversationId, fromMe: sql<boolean>`${messages.senderId} is not distinct from ${userId}`, fromStaff: messages.fromStaff, body: messages.body, sentAt: messages.createdAt })
        .from(messages)
        .where(and(inArray(messages.conversationId, convoIds), isNull(messages.hiddenAt)))
        .orderBy(asc(messages.id))
    : [];

  return {
    exportedAt: now.toISOString(),
    about: "Everything StudyNest holds about you that you can download. Ask us at studynest.au/contact if anything looks wrong.",
    account: { ...user, roles },
    personalDetails: profile ?? null,
    hosting: host
      ? {
          ...omit(host, ["photoKey", "photoApprovedBy", "reviewedBy"]),
          hasProfilePhoto: !!host.photoKey,
          photoIdChecks: ids,
          stripeIdentity: idCheck ?? null,
          policeChecks: checks,
          rightToHostDocuments: proofs,
          payoutAccount: payout ?? null,
          moneyRecords: money,
        }
      : null,
    studentProfile: student ? omit(student, ["userId"]) : null,
    listings: myListings.map((l) => ({ ...omit(l, ["reviewedBy", "hostId"]), photos: photoCounts.filter((p) => p.listingId === l.id).length })),
    conversations: convos.map((c) => ({
      subject: c.subject,
      kind: c.kind,
      status: c.status,
      messages: msgs.filter((m) => m.conversationId === c.id).map((m) => omit(m, ["conversationId"])),
    })),
  };
}
