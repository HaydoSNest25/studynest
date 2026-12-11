// Proof of income and staff affordability checks (D-020).
// Students upload documents; staff read them, enter each income line into the
// calculator, and save. Saving records the working (append-only) and DELETES every
// document the student had waiting. Hosts only ever see "Rent covered" or "Rent is a
// stretch", worked out against their room's rent. Never the documents, the amounts
// or where the money comes from.
import { enforce } from "@/modules/security/limits";
import { randomUUID } from "node:crypto";
import { and, desc, eq, gte, inArray } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { affordabilityAssessments, affordabilityLines, auditLog, platformSettings, incomeCategory, incomeDocuments, incomeDocumentType, incomeFrequency, userRoles, users } from "@/db/schema";
import { parseAudToCents } from "@/lib/money";
import type { Role } from "@/modules/auth/roles";
import { MAX_PROOF_BYTES, sniffDocument } from "@/modules/hosts/property-proofs";
import { getPlatformSetting } from "@/modules/listings/listings";
import type { PhotoStore } from "@/modules/photos/store";
import { verdict, work, type Working } from "./calc";

export class AffordabilityError extends Error {}

export type IncomeDocType = (typeof incomeDocumentType.enumValues)[number];

export const INCOME_DOC_LABEL: Record<IncomeDocType, string> = {
  payslip: "Recent payslips",
  bank_statement: "Bank statement (shows regular money in)",
  centrelink_statement: "Centrelink income statement",
  scholarship_letter: "Scholarship or bursary letter",
  employment_letter: "Job offer or employment letter",
  family_support_letter: "Letter from family who support you or will guarantee rent",
  savings_statement: "Savings account statement",
  other: "Something else that shows money in",
};

/** How long a check stays good before the student shows proof again. */
const VALID_MONTHS = 6;
const MAX_PENDING_DOCS = 8;

const isStaff = (roles: readonly Role[]) => roles.includes("staff") || roles.includes("admin");

// ---- Student uploads ----

export const incomeUploadSchema = z.object({ documentType: z.enum(incomeDocumentType.enumValues, { error: "Choose what the document is." }) });

export async function uploadIncomeDocument(db: Database, store: PhotoStore, studentId: string, documentType: IncomeDocType, bytes: Uint8Array, now = new Date()) {
  await enforce(db, "upload", studentId, (m) => new AffordabilityError(m), now);
  if (bytes.length === 0) throw new AffordabilityError("Choose a file to upload.");
  if (bytes.length > MAX_PROOF_BYTES) throw new AffordabilityError("That file is over 4 MB. Try a photo of the page, or a smaller PDF.");
  const kind = sniffDocument(bytes);
  if (!kind) throw new AffordabilityError("Upload a PDF, JPEG or PNG file.");
  const key = `income/${randomUUID()}.${kind.ext}`;
  await store.put(key, bytes, kind.contentType);
  try {
    await db.transaction(async (tx) => {
      const [r] = await tx.select({ role: userRoles.role }).from(userRoles).where(and(eq(userRoles.userId, studentId), eq(userRoles.role, "student")));
      if (!r) throw new AffordabilityError("Only student accounts can do that.");
      const pending = await tx
        .select({ id: incomeDocuments.id })
        .from(incomeDocuments)
        .where(and(eq(incomeDocuments.studentId, studentId), eq(incomeDocuments.status, "pending")))
        .for("update");
      if (pending.length >= MAX_PENDING_DOCS) throw new AffordabilityError("That's plenty for our team to check. Remove one before adding another.");
      await tx.insert(incomeDocuments).values({ studentId, documentType, storageKey: key, contentType: kind.contentType, sizeBytes: bytes.length, uploadedAt: now });
      await tx.insert(auditLog).values({ actorUserId: studentId, action: "income.document_uploaded", entityType: "student", entityId: studentId, details: { documentType } });
    });
  } catch (error) {
    await store.remove(key).catch(() => {});
    throw error;
  }
}

export async function removeIncomeDocument(db: Database, store: PhotoStore, studentId: string, id: number) {
  const key = await db.transaction(async (tx) => {
    const [d] = await tx
      .select({ key: incomeDocuments.storageKey, status: incomeDocuments.status })
      .from(incomeDocuments)
      .where(and(eq(incomeDocuments.id, id), eq(incomeDocuments.studentId, studentId)))
      .for("update");
    if (!d) throw new AffordabilityError("That document isn't there any more.");
    if (d.status !== "pending") throw new AffordabilityError("Our team has already checked that document.");
    await tx.delete(incomeDocuments).where(eq(incomeDocuments.id, id));
    await tx.insert(auditLog).values({ actorUserId: studentId, action: "income.document_removed", entityType: "student", entityId: studentId });
    return d.key;
  });
  if (key) await store.remove(key).catch(() => {});
}

export async function listIncomeDocuments(db: Database, studentId: string) {
  return db.select().from(incomeDocuments).where(eq(incomeDocuments.studentId, studentId)).orderBy(desc(incomeDocuments.uploadedAt), desc(incomeDocuments.id));
}

/** The stored file, for staff only, while it waits to be checked. Never their own. */
export async function incomeFileForStaff(db: Database, viewer: { id: string; roles: readonly Role[] }, id: number) {
  if (!isStaff(viewer.roles)) return null;
  const [d] = await db
    .select({ key: incomeDocuments.storageKey, contentType: incomeDocuments.contentType, studentId: incomeDocuments.studentId })
    .from(incomeDocuments)
    .where(eq(incomeDocuments.id, id));
  if (!d?.key || d.studentId === viewer.id) return null;
  return { key: d.key, contentType: d.contentType };
}

/** Students with income documents waiting, oldest first (staff queue). */
export async function studentsWithIncomeWaiting(db: Database) {
  const rows = await db
    .select({ studentId: incomeDocuments.studentId, name: users.name, uploadedAt: incomeDocuments.uploadedAt })
    .from(incomeDocuments)
    .innerJoin(users, eq(users.id, incomeDocuments.studentId))
    .where(eq(incomeDocuments.status, "pending"))
    .orderBy(incomeDocuments.uploadedAt);
  const seen = new Map<string, { studentId: string; name: string; since: Date; count: number }>();
  for (const r of rows) {
    const s = seen.get(r.studentId);
    if (s) s.count++;
    else seen.set(r.studentId, { studentId: r.studentId, name: r.name, since: r.uploadedAt, count: 1 });
  }
  return [...seen.values()];
}

// ---- Staff working ----

const dollars = (message: string) =>
  z
    .string()
    .trim()
    .optional()
    .transform((v, ctx) => {
      if (!v) return 0;
      const cents = parseAudToCents(v);
      if (cents === null || cents < 0 || cents > 100_000_000) {
        ctx.addIssue({ code: "custom", message });
        return z.NEVER;
      }
      return cents;
    });

export const lineSchema = z.object({
  category: z.enum(incomeCategory.enumValues, { error: "Choose where the money comes from." }),
  description: z.string().trim().max(80, "Keep the description under 80 characters.").optional().transform((v) => v || null),
  amount: dollars("Enter each amount in dollars, like 450 or 1,200.50.").refine((c) => c > 0, "Enter an amount above $0."),
  frequency: z.enum(incomeFrequency.enumValues, { error: "Choose how often the money comes in." }),
});

export const assessmentSchema = z.object({
  studentId: z.string().min(1),
  lines: z.array(lineSchema).max(12, "Up to 12 income lines."),
  savings: dollars("Enter savings in dollars."),
  guarantor: dollars("Enter the guaranteed amount in dollars."),
  note: z.string().trim().max(500, "Keep the note under 500 characters.").optional().transform((v) => v || null),
});
export type AssessmentInput = z.infer<typeof assessmentSchema>;

const addMonthsIso = (d: Date, months: number) => {
  const out = new Date(d);
  out.setUTCMonth(out.getUTCMonth() + months);
  return out.toISOString().slice(0, 10);
};

/**
 * Saves the working and deletes every document the student had waiting, in one step.
 * The file deletes run inside the transaction: if one fails, nothing is recorded.
 */
export async function recordAssessment(db: Database, store: PhotoStore | null, staff: { id: string; roles: readonly Role[] }, input: AssessmentInput, now = new Date()) {
  if (!isStaff(staff.roles)) throw new AffordabilityError("Only the team can do that.");
  if (staff.id === input.studentId) throw new AffordabilityError("Someone else must check your own income.");
  if (input.note && /\d{6,}/.test(input.note.replace(/\s/g, ""))) throw new AffordabilityError("Please don't copy account or reference numbers into the note.");
  if (input.lines.length === 0 && input.savings === 0 && input.guarantor === 0) throw new AffordabilityError("Add at least one income line, savings or a guarantee.");
  return db.transaction(async (tx) => {
    const [r] = await tx.select({ role: userRoles.role }).from(userRoles).where(and(eq(userRoles.userId, input.studentId), eq(userRoles.role, "student")));
    if (!r) throw new AffordabilityError("That person isn't a student.");
    const percent = await getPlatformSetting(tx, "affordability_max_rent_percent", now);
    const w = work(
      input.lines.map((l) => ({ category: l.category, amountCents: l.amount, frequency: l.frequency, description: l.description })),
      input.savings,
      input.guarantor,
      percent,
    );
    const [a] = await tx
      .insert(affordabilityAssessments)
      .values({
        studentId: input.studentId,
        assessedBy: staff.id,
        weeklyIncomeCents: w.weeklyIncomeCents,
        savingsCents: w.savingsCents,
        guarantorCents: w.guarantorCents,
        maxRentPercent: percent,
        note: input.note,
        validUntil: addMonthsIso(now, VALID_MONTHS),
        createdAt: now,
      })
      .returning({ id: affordabilityAssessments.id });
    if (w.lines.length) {
      await tx.insert(affordabilityLines).values(
        w.lines.map((l) => ({ assessmentId: a!.id, category: l.category, description: l.description ?? null, amountCents: l.amountCents, frequency: l.frequency, weeklyCents: l.weeklyCents })),
      );
    }
    const waiting = await tx
      .select({ id: incomeDocuments.id, key: incomeDocuments.storageKey })
      .from(incomeDocuments)
      .where(and(eq(incomeDocuments.studentId, input.studentId), eq(incomeDocuments.status, "pending")))
      .for("update");
    if (waiting.length && !store) throw new AffordabilityError("File storage isn't set up on this site.");
    for (const d of waiting) {
      await tx.update(incomeDocuments).set({ status: "checked", storageKey: null, checkedBy: staff.id, checkedAt: now, fileDeletedAt: now }).where(eq(incomeDocuments.id, d.id));
    }
    await tx.insert(auditLog).values({
      actorUserId: staff.id,
      action: "income.assessed",
      entityType: "student",
      entityId: input.studentId,
      details: { assessmentId: a!.id, documentsDeleted: waiting.length },
    });
    for (const d of waiting) if (d.key) await store!.remove(d.key);
    return { id: a!.id, working: w, documentsDeleted: waiting.length };
  });
}

export type Assessment = typeof affordabilityAssessments.$inferSelect;

/** The newest check still in date, or null. */
export async function currentAssessment(db: Database, studentId: string, now = new Date()): Promise<Assessment | null> {
  const today = now.toISOString().slice(0, 10);
  const [a] = await db
    .select()
    .from(affordabilityAssessments)
    .where(and(eq(affordabilityAssessments.studentId, studentId), gte(affordabilityAssessments.validUntil, today)))
    .orderBy(desc(affordabilityAssessments.createdAt), desc(affordabilityAssessments.id))
    .limit(1);
  return a ?? null;
}

/** Every check with its lines and who did it, newest first (staff and the student only). */
export async function assessmentHistory(db: Database, studentId: string) {
  const rows = await db
    .select({ a: affordabilityAssessments, by: users.name })
    .from(affordabilityAssessments)
    .leftJoin(users, eq(users.id, affordabilityAssessments.assessedBy))
    .where(eq(affordabilityAssessments.studentId, studentId))
    .orderBy(desc(affordabilityAssessments.createdAt), desc(affordabilityAssessments.id));
  const lines = rows.length
    ? await db.select().from(affordabilityLines).where(inArray(affordabilityLines.assessmentId, rows.map((r) => r.a.id))).orderBy(affordabilityLines.id)
    : [];
  return rows.map((r) => ({ ...r.a, assessedByName: r.by, lines: lines.filter((l) => l.assessmentId === r.a.id) }));
}

export type RentBadge = "covered" | "stretch" | "unchecked";

/** What a host sees for one application. */
export function rentBadge(a: Pick<Assessment, "weeklyIncomeCents" | "savingsCents" | "guarantorCents" | "maxRentPercent"> | null, weeklyRentCents: number, weeks: number): RentBadge {
  if (!a) return "unchecked";
  const w: Pick<Working, "weeklyIncomeCents" | "maxWeeklyRentCents" | "supportCents"> = {
    weeklyIncomeCents: a.weeklyIncomeCents,
    maxWeeklyRentCents: Math.floor((a.weeklyIncomeCents * a.maxRentPercent) / 100),
    supportCents: a.savingsCents + a.guarantorCents,
  };
  return verdict(w, weeklyRentCents, weeks).covered ? "covered" : "stretch";
}

export const RENT_BADGE_LABEL: Record<RentBadge, string> = {
  covered: "Rent covered",
  stretch: "Rent is a stretch",
  unchecked: "Income not checked yet",
};

// ---- The rule itself (admin) ----

export const affordabilityRuleSchema = z.object({
  value: z.coerce.number({ error: "Enter a percentage." }).int("Whole numbers only.").min(10, "At least 10%.").max(100, "At most 100%."),
  reason: z.string().trim().min(5, "Give a short reason for the record.").max(500),
});

/** Takes effect straight away for new checks and badges. A new row each time; history is kept. */
export async function changeAffordabilityRule(db: Database, input: z.infer<typeof affordabilityRuleSchema> & { actorId: string }, now = new Date()) {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(platformSettings)
      .values({ key: "affordability_max_rent_percent", value: input.value, effectiveFrom: now, reason: input.reason, createdBy: input.actorId })
      .returning({ id: platformSettings.id });
    await tx.insert(auditLog).values({
      actorUserId: input.actorId,
      action: "setting.changed",
      entityType: "platform_setting",
      entityId: String(row!.id),
      details: { key: "affordability_max_rent_percent", value: input.value },
    });
  });
}
