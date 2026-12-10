// Police checks for hosts and the other adults in their home (milestone 15).
// Provider-agnostic: today staff record a check after seeing a current National
// Police Check certificate ("manual"); a provider integration later adds rows the
// same way. We keep the outcome and dates only, never certificates or their details.
import { and, desc, eq, ne } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { auditLog, hostBackgroundChecks } from "@/db/schema";
import type { Role } from "@/modules/auth/roles";

export class BackgroundCheckError extends Error {}
export type BackgroundCheck = typeof hostBackgroundChecks.$inferSelect;

// A clear check counts for three years from the certificate date (research note
// 10 Dec 2026; confirm with Hayden before launch).
export const RECHECK_YEARS = 3;
export const EXPIRY_WARN_DAYS = 60;

/** What a provider integration must offer. Nothing implements it until Hayden approves a provider. */
export interface BackgroundCheckProvider {
  readonly name: "national_crime_check";
  /** Start a check; returns the provider's reference and a link for the person to fill in their details. */
  requestCheck(subject: { name: string; email: string }): Promise<{ externalRef: string; inviteUrl: string }>;
  /** Latest outcome for a reference, mapped to our statuses. */
  fetchStatus(externalRef: string): Promise<{ status: "requested" | "in_progress" | "clear" | "needs_review"; checkedOn: string | null }>;
}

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
 * One answer for a household. Clear only when the host and every other adult in the
 * home (by the count in their details) have a current clear check, and nobody's check
 * needs review. The earliest expiry wins. People are matched by name, case-insensitively.
 */
export function summariseChecks(
  checks: Pick<BackgroundCheck, "status" | "subjectIsHost" | "subjectName" | "expiresOn">[],
  adultsInHome: number | null,
  now = new Date(),
): CheckSummary {
  const today = isoToday(now);
  const active = checks.filter((c) => c.status !== "withdrawn");
  if (active.some((c) => c.status === "needs_review")) return { state: "needs_review" };
  const required = Math.max(1, adultsInHome ?? 1);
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
      ? "A police check for this household needs review, so rooms can't go live yet."
      : `Rooms go live once every adult in the home has a current police check (${s.covered} of ${s.required} done${s.hostCovered ? "" : ", including the host"}).`,
  );
}
