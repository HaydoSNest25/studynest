// Changing your own account details (D-032). Email and password changes go through
// Better Auth (from our server actions); names are changed here because some are locked.
import { and, eq, inArray } from "drizzle-orm";
import type { Database } from "@/db/client";
import { auditLog, hostProfiles, studentVerifications, users } from "@/db/schema";

export class AccountError extends Error {}

/**
 * A name that staff matched to ID (hosts sent for checking or approved) or that a student
 * check was done against can only be changed by our team, so nobody can take on another
 * person's checked identity.
 */
export async function nameLocked(db: Database, userId: string): Promise<boolean> {
  const [host] = await db
    .select({ id: hostProfiles.userId })
    .from(hostProfiles)
    .where(and(eq(hostProfiles.userId, userId), inArray(hostProfiles.status, ["submitted", "approved"])));
  if (host) return true;
  const [student] = await db
    .select({ id: studentVerifications.id })
    .from(studentVerifications)
    .where(and(eq(studentVerifications.userId, userId), eq(studentVerifications.status, "verified")))
    .limit(1);
  return Boolean(student);
}

export function cleanName(raw: string): string {
  const name = raw.replace(/\s+/g, " ").trim();
  if (name.length < 2) throw new AccountError("Please enter your full name.");
  if (name.length > 100) throw new AccountError("Names can be at most 100 characters.");
  if (/[<>{}\[\]\\/@:]|https?|www\./i.test(name)) throw new AccountError("Names can only use letters, spaces, hyphens and apostrophes.");
  return name;
}

export async function changeName(db: Database, userId: string, raw: string) {
  const name = cleanName(raw);
  if (await nameLocked(db, userId)) throw new AccountError("Your name was checked against your ID, so our team needs to change it. Please contact us.");
  await db.transaction(async (tx) => {
    await tx.update(users).set({ name, updatedAt: new Date() }).where(eq(users.id, userId));
    await tx.insert(auditLog).values({ actorUserId: userId, action: "account.name_changed", entityType: "user", entityId: userId });
  });
  return name;
}
