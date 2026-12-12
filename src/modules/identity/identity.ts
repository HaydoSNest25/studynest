// Photo ID through Stripe Identity: hosts (milestone 12, D-011) and, from D-068, students
// before their first application. One check per person, whichever role asked for it. A passed check whose
// name matches the account and shows the host is 18 or over is recorded as an
// identity check, which is what staff approval needs. Anything else is left for
// staff, who can still check ID on a video call.
import { and, eq } from "drizzle-orm";
import type { Database } from "@/db/client";
import { auditLog, hostIdentitySessions, hostProfiles, identityChecks, profiles } from "@/db/schema";
import { isAdult, namesMatch, type StripeIdentity } from "./stripe-identity";

export class IdentityError extends Error {}

export type IdentityRow = typeof hostIdentitySessions.$inferSelect;
export type IdentityState = "not_started" | "in_progress" | "processing" | "passed" | "needs_staff" | "retry";

/** One plain answer for the host and staff screens. */
export function identityState(row: IdentityRow | null | undefined): IdentityState {
  if (!row) return "not_started";
  if (row.status === "processing") return "processing";
  if (row.status === "verified") return row.nameMatches && row.adult ? "passed" : "needs_staff";
  if (row.status === "canceled" || row.lastErrorCode) return "retry";
  return "in_progress";
}

export async function getIdentitySession(db: Database, userId: string) {
  const [row] = await db.select().from(hostIdentitySessions).where(eq(hostIdentitySessions.userId, userId));
  return row ?? null;
}

const OPEN_TO: string[] = ["draft", "submitted", "changes_requested"];

/**
 * Returns a session the host can use now: their current one if Stripe is still
 * waiting for them, otherwise a fresh one (after a cancelled or failed attempt).
 */
export type IdentityFor = "host" | "student";

export async function startIdentityCheck(
  db: Database,
  stripe: StripeIdentity,
  input: { userId: string; returnUrl: string; who?: IdentityFor },
) {
  const who = input.who ?? "host";
  if (who === "host") {
    const [profile] = await db.select({ status: hostProfiles.status }).from(hostProfiles).where(eq(hostProfiles.userId, input.userId));
    if (!profile || !OPEN_TO.includes(profile.status)) throw new IdentityError("ID checks are only needed while your application is open.");
  } else {
    const [done] = await db.select({ id: identityChecks.id }).from(identityChecks).where(eq(identityChecks.userId, input.userId)).limit(1);
    if (done) throw new IdentityError("Your photo ID is already verified.");
  }
  const current = await getIdentitySession(db, input.userId);
  if (current?.status === "verified" || current?.status === "processing") {
    throw new IdentityError("Your ID check is already done or being checked.");
  }
  if (current?.status === "requires_input" && !current.lastErrorCode) {
    const session = await stripe.retrieveSession(current.stripeSessionId);
    if (session.status === "requires_input" && session.url && !session.lastErrorCode) return session.url;
  }
  const session = await stripe.createSession({ userId: input.userId, returnUrl: input.returnUrl });
  if (session.livemode) throw new IdentityError("Live Stripe checks are not allowed yet.");
  if (!session.url) throw new IdentityError("Stripe didn't return a verification page. Please try again.");
  await db.transaction(async (tx) => {
    const values = {
      stripeSessionId: session.id,
      status: session.status,
      lastErrorCode: null,
      nameMatches: null,
      adult: null,
      checkedAt: new Date(),
      updatedAt: new Date(),
    };
    await tx
      .insert(hostIdentitySessions)
      .values({ userId: input.userId, ...values })
      .onConflictDoUpdate({ target: hostIdentitySessions.userId, set: values });
    await tx.insert(auditLog).values({
      actorUserId: input.userId,
      action: `${who}.identity_started`,
      entityType: who,
      entityId: input.userId,
      details: { stripeSessionId: session.id, testMode: true },
    });
  });
  return session.url;
}

/** Asks Stripe for the result and saves it. Safe to call any number of times. */
export async function refreshIdentityCheck(
  db: Database,
  stripe: StripeIdentity,
  userId: string,
  actorUserId = userId,
  now = new Date(),
  who: IdentityFor = "host",
) {
  const current = await getIdentitySession(db, userId);
  if (!current || current.status === "verified") return current;
  const session = await stripe.retrieveSession(current.stripeSessionId);
  if (session.livemode || session.id !== current.stripeSessionId) throw new IdentityError("Stripe returned an unexpected session.");

  let nameMatches: boolean | null = null;
  let adult: boolean | null = null;
  if (session.status === "verified") {
    // Read the name and date of birth, compare, and keep only the yes/no answers.
    const [person, [names]] = await Promise.all([
      stripe.verifiedPerson(session.id),
      db.select({ givenName: profiles.givenName, familyName: profiles.familyName }).from(profiles).where(eq(profiles.userId, userId)),
    ]);
    nameMatches = namesMatch(person, names ?? { givenName: null, familyName: null });
    adult = isAdult(person.dob, now);
  }

  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(hostIdentitySessions)
      .set({ status: session.status, lastErrorCode: session.lastErrorCode, nameMatches, adult, checkedAt: now, updatedAt: now })
      .where(and(eq(hostIdentitySessions.userId, userId), eq(hostIdentitySessions.stripeSessionId, session.id)))
      .returning();
    if (!row || row.status === current.status && row.lastErrorCode === current.lastErrorCode) return row ?? null;
    const state = identityState(row);
    if (state === "passed") {
      await tx.insert(identityChecks).values({
        userId,
        method: "stripe_identity",
        documentType: null,
        nameMatches: true,
        photoMatches: true,
        checkedBy: null,
        checkedAt: now,
        note: null,
      });
    }
    await tx.insert(auditLog).values({
      actorUserId,
      action: state === "passed" ? `${who}.identity_checked` : `${who}.identity_status_changed`,
      entityType: who,
      entityId: userId,
      details: { method: "stripe_identity", state, ...(row.lastErrorCode ? { errorCode: row.lastErrorCode } : {}) },
    });
    return row;
  });
}

/**
 * A person has passed photo ID (D-067, D-068) when Stripe Identity verified them, or when Stripe verified a real adult ID but the name didn't match the
 * account exactly (a nickname, a new surname) and staff then checked it on a call.
 */
export async function identityOk(db: Pick<Database, "select">, userId: string): Promise<boolean> {
  const checks = await db.select({ method: identityChecks.method }).from(identityChecks).where(eq(identityChecks.userId, userId));
  if (checks.some((c) => c.method === "stripe_identity")) return true;
  if (!checks.length) return false;
  const [session] = await db
    .select({ status: hostIdentitySessions.status, nameMatches: hostIdentitySessions.nameMatches, adult: hostIdentitySessions.adult })
    .from(hostIdentitySessions)
    .where(eq(hostIdentitySessions.userId, userId))
    .limit(1);
  return session?.status === "verified" && session.nameMatches === false && session.adult === true;
}
