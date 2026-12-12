// Police checks for hosts (milestone 15). Only the main host's check counts (D-044).
// Provider-agnostic: today staff record a check after seeing a current National
// Police Check certificate ("manual"); a provider integration later adds rows the
// same way. We keep the outcome and dates only, never certificates or their details.
import { and, desc, eq, inArray, isNotNull, ne } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { auditLog, hostBackgroundChecks, profiles, users } from "@/db/schema";
import type { NccClient, NccUpdate } from "./ncc";
import type { Role } from "@/modules/auth/roles";

export class BackgroundCheckError extends Error {}
export type BackgroundCheck = typeof hostBackgroundChecks.$inferSelect;

// A clear check counts for three years from the certificate date (research note
// 10 Dec 2026; confirm with Hayden before launch).
export const RECHECK_YEARS = 3;
export const EXPIRY_WARN_DAYS = 60;


const isoToday = (now: Date) => now.toISOString().slice(0, 10);

export function addYears(isoDate: string, years: number): string {
  const [y, m, d] = isoDate.split("-").map(Number) as [number, number, number];
  // 29 Feb rolls to 28 Feb in a non-leap year.
  const date = new Date(Date.UTC(y + years, m - 1, d));
  if (date.getUTCDate() !== d) date.setUTCDate(0);
  return date.toISOString().slice(0, 10);
}

export const manualCheckSchema = z
  .object({
    subjectName: z.string().trim().min(2, "Enter the person's full name.").max(120),
    subjectIsHost: z.enum(["yes", "no"], { error: "Say whether this is the host." }).transform((v) => v === "yes"),
    checkedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the date on the certificate."),
    outcome: z.enum(["clear", "needs_review"], { error: "Choose the outcome." }),
    note: z.string().trim().max(500).optional().transform((v) => v || null),
  })
  .refine((v) => v.outcome === "clear" || v.note, { path: ["note"], message: "Add a short note on what needs reviewing (no certificate details)." });

const isStaff = (roles: readonly Role[]) => roles.includes("staff") || roles.includes("admin");

export async function listBackgroundChecks(db: Database, hostId: string) {
  return db
    .select()
    .from(hostBackgroundChecks)
    .where(and(eq(hostBackgroundChecks.hostId, hostId), ne(hostBackgroundChecks.status, "withdrawn")))
    .orderBy(desc(hostBackgroundChecks.createdAt));
}

export async function recordManualCheck(
  db: Database,
  staff: { id: string; roles: readonly Role[] },
  hostId: string,
  input: z.infer<typeof manualCheckSchema>,
  now = new Date(),
) {
  if (!isStaff(staff.roles)) throw new BackgroundCheckError("Only the team can record police checks.");
  if (staff.id === hostId) throw new BackgroundCheckError("Someone else must record your own police check.");
  const today = isoToday(now);
  if (input.checkedOn > today) throw new BackgroundCheckError("The certificate date can't be in the future.");
  const expiresOn = addYears(input.checkedOn, RECHECK_YEARS);
  if (expiresOn <= today) throw new BackgroundCheckError(`That certificate is more than ${RECHECK_YEARS} years old. Ask for a new check.`);
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(hostBackgroundChecks)
      .values({
        hostId,
        subjectName: input.subjectName,
        subjectIsHost: input.subjectIsHost,
        provider: "manual",
        status: input.outcome,
        checkedOn: input.checkedOn,
        expiresOn,
        note: input.note,
        recordedBy: staff.id,
      })
      .returning();
    await tx.insert(auditLog).values({
      actorUserId: staff.id,
      action: "background_check.recorded",
      entityType: "host",
      entityId: hostId,
      details: { checkId: row!.id, outcome: input.outcome, subjectIsHost: input.subjectIsHost },
    });
    return row!;
  });
}

// ---- National Crime Check (D-076) ----

/**
 * Starts a National Crime Check for the host. One open check at a time: if one is
 * already open, its link is returned again. StudyNest pays NCC; the host's fee is
 * recorded separately (police_check_fee), as before.
 */
export async function startNccCheck(db: Database, ncc: NccClient, hostId: string, now = new Date()) {
  const [open] = await db
    .select()
    .from(hostBackgroundChecks)
    .where(and(eq(hostBackgroundChecks.hostId, hostId), eq(hostBackgroundChecks.provider, "national_crime_check"), inArray(hostBackgroundChecks.status, ["requested", "in_progress"])))
    .limit(1);
  if (open?.inviteUrl) return open;
  const [p] = await db.select({ email: users.email, name: users.name, given: profiles.givenName, family: profiles.familyName }).from(users).leftJoin(profiles, eq(profiles.userId, users.id)).where(eq(users.id, hostId));
  if (!p) throw new BackgroundCheckError("We couldn't find your account.");
  const firstName = p.given?.trim() || p.name.split(/\s+/)[0] || "";
  const lastName = p.family?.trim() || p.name.split(/\s+/).slice(1).join(" ");
  if (!firstName || !lastName) throw new BackgroundCheckError("Add your first and last name in About You first, exactly as on your ID.");
  const made = await ncc.createCheck({ firstName, lastName, email: p.email });
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(hostBackgroundChecks)
      .values({ hostId, subjectName: `${firstName} ${lastName}`.slice(0, 120), subjectIsHost: true, provider: "national_crime_check", externalRef: made.externalRef, inviteUrl: made.inviteUrl, status: "requested", createdAt: now, updatedAt: now })
      .returning();
    await tx.insert(auditLog).values({ actorUserId: hostId, action: "background_check.requested", entityType: "host", entityId: hostId, details: { checkId: row!.id, provider: "national_crime_check" } });
    return row!;
  });
}

/** Applies an NCC webhook. Unknown check ids are ignored (returns false). */
export async function applyNccUpdate(db: Database, update: NccUpdate, now = new Date()) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(hostBackgroundChecks)
      .where(and(eq(hostBackgroundChecks.provider, "national_crime_check"), eq(hostBackgroundChecks.externalRef, update.externalRef)))
      .for("update");
    if (!row || (row.status !== "requested" && row.status !== "in_progress")) return false;
    const set: Partial<BackgroundCheck> = { providerStatus: update.status, updatedAt: now };
    if (update.kind === "cancelled") set.status = "withdrawn";
    else {
      set.status = "in_progress";
      if (update.kind === "ready") set.resultReadyAt = row.resultReadyAt ?? now;
    }
    await tx.update(hostBackgroundChecks).set(set).where(eq(hostBackgroundChecks.id, row.id));
    await tx.insert(auditLog).values({ actorUserId: null, action: "background_check.provider_update", entityType: "host", entityId: row.hostId, details: { checkId: row.id, status: update.status } });
    return true;
  });
}

export const providerOutcomeSchema = z
  .object({
    checkId: z.coerce.number().int().positive(),
    checkedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the date on the result."),
    outcome: z.enum(["clear", "needs_review"], { error: "Choose the outcome." }),
    note: z.string().trim().max(500).optional().transform((v) => v || null),
  })
  .refine((v) => v.outcome === "clear" || v.note, { path: ["note"], message: "Add a short note on what needs reviewing (no certificate details)." });

/** Staff read the result in NCC's dashboard and record only the outcome and its date. */
export async function recordProviderOutcome(db: Database, staff: { id: string; roles: readonly Role[] }, input: z.infer<typeof providerOutcomeSchema>, now = new Date()) {
  if (!isStaff(staff.roles)) throw new BackgroundCheckError("Only the team can record police checks.");
  const today = isoToday(now);
  if (input.checkedOn > today) throw new BackgroundCheckError("The result date can't be in the future.");
  const expiresOn = addYears(input.checkedOn, RECHECK_YEARS);
  if (expiresOn <= today) throw new BackgroundCheckError(`That result is more than ${RECHECK_YEARS} years old.`);
  return db.transaction(async (tx) => {
    const [row] = await tx.select().from(hostBackgroundChecks).where(eq(hostBackgroundChecks.id, input.checkId)).for("update");
    if (!row || row.provider !== "national_crime_check" || (row.status !== "requested" && row.status !== "in_progress")) throw new BackgroundCheckError("That check isn't waiting for a result.");
    if (row.hostId === staff.id) throw new BackgroundCheckError("Someone else must record your own police check.");
    await tx
      .update(hostBackgroundChecks)
      .set({ status: input.outcome, checkedOn: input.checkedOn, expiresOn, note: input.note, recordedBy: staff.id, updatedAt: now })
      .where(eq(hostBackgroundChecks.id, row.id));
    await tx.insert(auditLog).values({ actorUserId: staff.id, action: "background_check.recorded", entityType: "host", entityId: row.hostId, details: { checkId: row.id, outcome: input.outcome, provider: "national_crime_check" } });
    return row.hostId;
  });
}

/** NCC checks with a result ready for staff to record, oldest first. */
export async function nccResultsWaiting(db: Database) {
  return db.select().from(hostBackgroundChecks).where(and(eq(hostBackgroundChecks.provider, "national_crime_check"), eq(hostBackgroundChecks.status, "in_progress"), isNotNull(hostBackgroundChecks.resultReadyAt))).orderBy(hostBackgroundChecks.resultReadyAt);
}

/** Take a record out of use (entered by mistake, or the person moved out). It stays in the database. */
export async function withdrawCheck(db: Database, staff: { id: string; roles: readonly Role[] }, checkId: number) {
  if (!isStaff(staff.roles)) throw new BackgroundCheckError("Only the team can do that.");
  await db.transaction(async (tx) => {
    const [row] = await tx
      .update(hostBackgroundChecks)
      .set({ status: "withdrawn", updatedAt: new Date() })
      .where(and(eq(hostBackgroundChecks.id, checkId), ne(hostBackgroundChecks.status, "withdrawn")))
      .returning({ hostId: hostBackgroundChecks.hostId });
    if (!row) throw new BackgroundCheckError("That check has already been withdrawn.");
    await tx.insert(auditLog).values({
      actorUserId: staff.id,
      action: "background_check.withdrawn",
      entityType: "host",
      entityId: row.hostId,
      details: { checkId },
    });
  });
}

export type CheckSummary =
  | { state: "needs_review" }
  | { state: "incomplete"; covered: number; required: number; hostCovered: boolean; pending: boolean; expiredOn: string | null }
  | { state: "clear"; covered: number; required: number; until: string; expiringSoon: boolean };

/**
 * One answer for a host. Clear only when the main host (the person the student signs
 * with) has a current clear check that doesn't need review (D-044: Hayden, 11 Dec 2026,
 * replaced "every adult in the home"). Checks for other adults can still be recorded
 * but don't count. `adultsInHome` is kept for callers but no longer used.
 */
export function summariseChecks(
  checks: Pick<BackgroundCheck, "status" | "subjectIsHost" | "subjectName" | "expiresOn">[],
  adultsInHome: number | null,
  now = new Date(),
): CheckSummary {
  const today = isoToday(now);
  void adultsInHome;
  const active = checks.filter((c) => c.status !== "withdrawn" && c.subjectIsHost);
  if (active.some((c) => c.status === "needs_review")) return { state: "needs_review" };
  const required = 1;
  const current = active.filter((c) => c.status === "clear" && c.expiresOn && c.expiresOn > today);
  const people = new Set(current.map((c) => (c.subjectIsHost ? "\u0000host" : c.subjectName.trim().toLowerCase())));
  const hostCovered = people.has("\u0000host");
  const covered = people.size;
  if (hostCovered && covered >= required) {
    const until = current.map((c) => c.expiresOn!).sort()[0]!;
    const warnFrom = new Date(`${until}T00:00:00Z`).getTime() - EXPIRY_WARN_DAYS * 86_400_000;
    return { state: "clear", covered, required, until, expiringSoon: now.getTime() >= warnFrom };
  }
  const lapsed = active.filter((c) => c.status === "clear" && c.expiresOn && c.expiresOn <= today).map((c) => c.expiresOn!).sort().at(-1) ?? null;
  const pending = active.some((c) => c.status === "requested" || c.status === "in_progress");
  return { state: "incomplete", covered, required, hostCovered, pending, expiredOn: lapsed };
}

/** Throws unless the household's checks are clear. Used before a room goes live. */
export async function assertChecksClear(db: Pick<Database, "select">, hostId: string, adultsInHome: number | null, now = new Date()) {
  const rows = await db
    .select({
      status: hostBackgroundChecks.status,
      subjectIsHost: hostBackgroundChecks.subjectIsHost,
      subjectName: hostBackgroundChecks.subjectName,
      expiresOn: hostBackgroundChecks.expiresOn,
    })
    .from(hostBackgroundChecks)
    .where(eq(hostBackgroundChecks.hostId, hostId));
  const s = summariseChecks(rows, adultsInHome, now);
  if (s.state === "clear") return;
  throw new BackgroundCheckError(
    s.state === "needs_review"
      ? "The host's police check needs review, so rooms can't go live yet."
      : "Rooms go live once the host has a current clear police check.",
  );
}
