// Proving someone is a student (D-019). Two ways:
//  1. A 6-digit code sent to their institution email (an address ending .edu.au).
//  2. A document (enrolment letter, CoE, student ID card, placement letter) that staff
//     look at. The FILE IS DELETED once staff record the outcome, like every document
//     we check; we keep only the type, outcome, date and who checked.
// Either gives a "Student verified" badge that lasts 12 months.
import { enforce } from "@/modules/security/limits";
import { createHash, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { and, desc, eq, gt, gte, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { auditLog, studentDocumentType, studentVerifications, userRoles, users } from "@/db/schema";
import type { Role } from "@/modules/auth/roles";
import { MAX_PROOF_BYTES, sniffDocument } from "@/modules/hosts/property-proofs";
import type { PhotoStore } from "@/modules/photos/store";

export class VerificationError extends Error {}

export type StudentDocType = (typeof studentDocumentType.enumValues)[number];
export type VerificationRow = typeof studentVerifications.$inferSelect;

export const STUDENT_DOC_LABEL: Record<StudentDocType, string> = {
  enrolment_letter: "Enrolment letter or statement from your institution",
  confirmation_of_enrolment: "Confirmation of Enrolment (CoE)",
  student_id_card: "Student ID card (photo of the front)",
  placement_letter: "Placement letter (clinical, teaching or work placement)",
};

const VALID_MONTHS = 12;
const CODE_MINUTES = 30;
const MAX_TRIES = 5;
const MAX_CODES_PER_DAY = 5;
const MAX_PENDING_DOCS = 3;

const addMonths = (d: Date, months: number) => {
  const out = new Date(d);
  out.setUTCMonth(out.getUTCMonth() + months);
  return out;
};

// ---- Institution email ----

/**
 * Australian universities and TAFEs use .edu.au addresses (often a student.
 * sub-domain). Other places can still verify with a document.
 */
export const institutionEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email({ error: "Enter your full student email address." }))
  .refine((e) => /\.edu\.au$/.test(e.split("@")[1] ?? ""), { error: "Use your university or TAFE email (it ends in .edu.au), or upload a document instead." });

const hashCode = (verificationId: number, code: string) => createHash("sha256").update(`${verificationId}:${code}`).digest("hex");

async function assertStudent(db: Database | Parameters<Parameters<Database["transaction"]>[0]>[0], userId: string) {
  const [r] = await db.select({ role: userRoles.role }).from(userRoles).where(and(eq(userRoles.userId, userId), eq(userRoles.role, "student")));
  if (!r) throw new VerificationError("Only student accounts can do that.");
}

/**
 * Starts an email check and returns the code for the caller to send. The code itself
 * is never stored, only a hash. Any older unfinished email check is replaced.
 */
export async function startEmailCheck(db: Database, userId: string, rawEmail: string, now = new Date()) {
  const parsed = institutionEmailSchema.safeParse(rawEmail);
  if (!parsed.success) throw new VerificationError(parsed.error.issues[0]!.message);
  const email = parsed.data;
  return db.transaction(async (tx) => {
    await assertStudent(tx, userId);
    const dayAgo = new Date(now.getTime() - 86_400_000);
    const [{ sent }] = await tx
      .select({ sent: sql<number>`count(*)::int` })
      .from(studentVerifications)
      .where(and(eq(studentVerifications.userId, userId), eq(studentVerifications.method, "institution_email"), gte(studentVerifications.createdAt, dayAgo)));
    if (sent! >= MAX_CODES_PER_DAY) throw new VerificationError("You've asked for a lot of codes today. Try again tomorrow, or upload a document instead.");
    // One institution email proves one person: it can't verify a second account.
    const [taken] = await tx
      .select({ id: studentVerifications.id })
      .from(studentVerifications)
      .where(
        and(
          eq(studentVerifications.institutionEmail, email),
          eq(studentVerifications.status, "verified"),
          ne(studentVerifications.userId, userId),
          gt(studentVerifications.expiresAt, now),
        ),
      );
    if (taken) throw new VerificationError("That email has already been used to verify another account. Upload a document instead, or contact us.");
    await tx
      .delete(studentVerifications)
      .where(and(eq(studentVerifications.userId, userId), eq(studentVerifications.method, "institution_email"), eq(studentVerifications.status, "pending")));
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    const [row] = await tx
      .insert(studentVerifications)
      .values({ userId, method: "institution_email", institutionEmail: email, codeExpiresAt: new Date(now.getTime() + CODE_MINUTES * 60_000), createdAt: now })
      .returning({ id: studentVerifications.id });
    await tx.update(studentVerifications).set({ codeHash: hashCode(row!.id, code) }).where(eq(studentVerifications.id, row!.id));
    await tx.insert(auditLog).values({ actorUserId: userId, action: "student.email_code_sent", entityType: "student", entityId: userId, details: { domain: email.split("@")[1] } });
    return { email, code };
  });
}

export const codeSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/\s/g, ""))
  .pipe(z.string().regex(/^\d{6}$/, { error: "Enter the 6-digit code from the email." }));

/** Checks the code. Five wrong tries and the student must ask for a new one. */
export async function confirmEmailCode(db: Database, userId: string, rawCode: string, now = new Date()) {
  const parsed = codeSchema.safeParse(rawCode);
  if (!parsed.success) throw new VerificationError(parsed.error.issues[0]!.message);
  const outcome = await db.transaction(async (tx) => {
    const [v] = await tx
      .select()
      .from(studentVerifications)
      .where(and(eq(studentVerifications.userId, userId), eq(studentVerifications.method, "institution_email"), eq(studentVerifications.status, "pending")))
      .orderBy(desc(studentVerifications.createdAt))
      .limit(1)
      .for("update");
    if (!v?.codeHash) throw new VerificationError("Ask for a code first.");
    if (!v.codeExpiresAt || v.codeExpiresAt <= now) throw new VerificationError("That code has expired. Send a new one.");
    if (v.attempts >= MAX_TRIES) throw new VerificationError("Too many wrong tries. Send a new code.");
    const ok = timingSafeEqual(Buffer.from(hashCode(v.id, parsed.data)), Buffer.from(v.codeHash));
    if (!ok) {
      await tx.update(studentVerifications).set({ attempts: v.attempts + 1 }).where(eq(studentVerifications.id, v.id));
      return { ok: false as const, left: MAX_TRIES - v.attempts - 1 };
    }
    await tx
      .update(studentVerifications)
      .set({ status: "verified", codeHash: null, codeExpiresAt: null, verifiedAt: now, expiresAt: addMonths(now, VALID_MONTHS) })
      .where(eq(studentVerifications.id, v.id));
    await tx.insert(auditLog).values({ actorUserId: userId, action: "student.verified", entityType: "student", entityId: userId, details: { method: "institution_email" } });
    return { ok: true as const };
  });
  if (!outcome.ok) {
    throw new VerificationError(outcome.left > 0 ? `That code isn't right. ${outcome.left} ${outcome.left === 1 ? "try" : "tries"} left.` : "Too many wrong tries. Send a new code.");
  }
}

// ---- Documents ----

export const docUploadSchema = z.object({
  documentType: z.enum(studentDocumentType.enumValues, { error: "Choose what the document is." }),
});

export async function uploadStudentDocument(db: Database, store: PhotoStore, userId: string, documentType: StudentDocType, bytes: Uint8Array, now = new Date()) {
  await enforce(db, "upload", userId, (m) => new VerificationError(m), now);
  if (bytes.length === 0) throw new VerificationError("Choose a file to upload.");
  if (bytes.length > MAX_PROOF_BYTES) throw new VerificationError("That file is over 4 MB. Try a photo of the page, or a smaller PDF.");
  const kind = sniffDocument(bytes);
  if (!kind) throw new VerificationError("Upload a PDF, JPEG or PNG file.");
  const key = `student-docs/${randomUUID()}.${kind.ext}`;
  await store.put(key, bytes, kind.contentType);
  try {
    await db.transaction(async (tx) => {
      await assertStudent(tx, userId);
      const pending = await tx
        .select({ id: studentVerifications.id })
        .from(studentVerifications)
        .where(and(eq(studentVerifications.userId, userId), eq(studentVerifications.method, "document"), eq(studentVerifications.status, "pending")))
        .for("update");
      if (pending.length >= MAX_PENDING_DOCS) throw new VerificationError("Our team is already checking your documents. Remove one before adding another.");
      await tx.insert(studentVerifications).values({ userId, method: "document", documentType, storageKey: key, contentType: kind.contentType, sizeBytes: bytes.length, createdAt: now });
      await tx.insert(auditLog).values({ actorUserId: userId, action: "student.document_uploaded", entityType: "student", entityId: userId, details: { documentType } });
    });
  } catch (error) {
    await store.remove(key).catch(() => {});
    throw error;
  }
}

/** A student takes back a document staff haven't looked at yet. */
export async function removeStudentDocument(db: Database, store: PhotoStore, userId: string, id: number) {
  const key = await db.transaction(async (tx) => {
    const [v] = await tx
      .select({ key: studentVerifications.storageKey, status: studentVerifications.status })
      .from(studentVerifications)
      .where(and(eq(studentVerifications.id, id), eq(studentVerifications.userId, userId), eq(studentVerifications.method, "document")))
      .for("update");
    if (!v) throw new VerificationError("That document isn't there any more.");
    if (v.status !== "pending") throw new VerificationError("Our team has already checked that document.");
    await tx.delete(studentVerifications).where(eq(studentVerifications.id, id));
    await tx.insert(auditLog).values({ actorUserId: userId, action: "student.document_removed", entityType: "student", entityId: userId });
    return v.key;
  });
  if (key) await store.remove(key).catch(() => {});
}

// ---- Where a student is up to ----

export type VerificationState =
  | { state: "verified"; method: VerificationRow["method"]; verifiedAt: Date; expiresAt: Date; renewSoon: boolean }
  | { state: "unverified"; expiredAt: Date | null };

export async function listVerifications(db: Database, userId: string) {
  return db
    .select()
    .from(studentVerifications)
    .where(eq(studentVerifications.userId, userId))
    .orderBy(desc(studentVerifications.createdAt), desc(studentVerifications.id));
}

/** The badge state from a student's rows: the latest unexpired verification wins. */
export function verificationState(rows: Pick<VerificationRow, "status" | "method" | "verifiedAt" | "expiresAt">[], now = new Date()): VerificationState {
  const verified = rows
    .filter((r) => r.status === "verified" && r.verifiedAt && r.expiresAt)
    .sort((a, b) => b.expiresAt!.getTime() - a.expiresAt!.getTime());
  const best = verified[0];
  if (best && best.expiresAt! > now) {
    return { state: "verified", method: best.method, verifiedAt: best.verifiedAt!, expiresAt: best.expiresAt!, renewSoon: best.expiresAt!.getTime() - now.getTime() < 30 * 86_400_000 };
  }
  return { state: "unverified", expiredAt: best?.expiresAt ?? null };
}

/** Which of these people have a current "Student verified" badge (for hosts' and staff views). */
export async function verifiedStudents(db: Database, userIds: string[], now = new Date()) {
  if (!userIds.length) return new Set<string>();
  const rows = await db
    .selectDistinct({ userId: studentVerifications.userId })
    .from(studentVerifications)
    .where(and(inArray(studentVerifications.userId, userIds), eq(studentVerifications.status, "verified"), gt(studentVerifications.expiresAt, now)));
  return new Set(rows.map((r) => r.userId));
}

// ---- Staff ----

const isStaff = (roles: readonly Role[]) => roles.includes("staff") || roles.includes("admin");

/** The stored file, for staff only, while it's waiting to be checked. Never their own. */
export async function studentDocFileForStaff(db: Database, viewer: { id: string; roles: readonly Role[] }, id: number) {
  if (!isStaff(viewer.roles)) return null;
  const [v] = await db
    .select({ key: studentVerifications.storageKey, contentType: studentVerifications.contentType, userId: studentVerifications.userId })
    .from(studentVerifications)
    .where(and(eq(studentVerifications.id, id), eq(studentVerifications.method, "document")));
  if (!v?.key || !v.contentType || v.userId === viewer.id) return null;
  return { key: v.key, contentType: v.contentType };
}

export const studentDocReviewSchema = z
  .object({
    verificationId: z.coerce.number().int().positive(),
    decision: z.enum(["accept", "reject"]),
    note: z.string().trim().max(300, "Keep the note under 300 characters.").optional().transform((v) => v || null),
  })
  .refine((v) => v.decision === "accept" || v.note, { path: ["note"], message: "Tell the student what was wrong, so they can try again." });

/**
 * Staff record what they saw; the file is deleted in the same step (inside the
 * transaction, so a failed delete records nothing and staff simply try again).
 */
export async function reviewStudentDocument(
  db: Database,
  store: PhotoStore | null,
  staff: { id: string; roles: readonly Role[] },
  input: z.infer<typeof studentDocReviewSchema>,
  now = new Date(),
) {
  if (!isStaff(staff.roles)) throw new VerificationError("Only the team can do that.");
  if (!store) throw new VerificationError("File storage isn't set up on this site.");
  if (input.note && /\d{6,}/.test(input.note.replace(/\s/g, ""))) throw new VerificationError("Please don't copy numbers from the document into the note.");
  return db.transaction(async (tx) => {
    const [v] = await tx
      .select({ key: studentVerifications.storageKey, status: studentVerifications.status, userId: studentVerifications.userId, documentType: studentVerifications.documentType, method: studentVerifications.method })
      .from(studentVerifications)
      .where(eq(studentVerifications.id, input.verificationId))
      .for("update");
    if (!v || v.method !== "document") throw new VerificationError("That document isn't there any more.");
    if (v.userId === staff.id) throw new VerificationError("Someone else must check your own documents.");
    if (v.status !== "pending") throw new VerificationError("That document has already been checked.");
    const accepted = input.decision === "accept";
    await tx
      .update(studentVerifications)
      .set({
        status: accepted ? "verified" : "rejected",
        storageKey: null,
        reviewedBy: staff.id,
        reviewedAt: now,
        reviewNote: input.note,
        fileDeletedAt: now,
        ...(accepted ? { verifiedAt: now, expiresAt: addMonths(now, VALID_MONTHS) } : {}),
      })
      .where(eq(studentVerifications.id, input.verificationId));
    await tx.insert(auditLog).values({
      actorUserId: staff.id,
      action: accepted ? "student.verified" : "student.document_rejected",
      entityType: "student",
      entityId: v.userId,
      details: { method: "document", documentType: v.documentType, fileDeleted: true },
    });
    if (v.key) await store.remove(v.key);
    return { userId: v.userId, accepted };
  });
}

/** Documents waiting for the team, oldest first. */
export async function pendingStudentDocuments(db: Database) {
  return db
    .select({
      id: studentVerifications.id,
      userId: studentVerifications.userId,
      name: users.name,
      email: users.email,
      documentType: studentVerifications.documentType,
      contentType: studentVerifications.contentType,
      sizeBytes: studentVerifications.sizeBytes,
      createdAt: studentVerifications.createdAt,
    })
    .from(studentVerifications)
    .innerJoin(users, eq(users.id, studentVerifications.userId))
    .where(and(eq(studentVerifications.method, "document"), eq(studentVerifications.status, "pending")))
    .orderBy(studentVerifications.createdAt, studentVerifications.id);
}

/** The last checks staff (or the email code) recorded, for the team's history. */
export async function recentStudentChecks(db: Database, limit = 30) {
  return db
    .select({
      id: studentVerifications.id,
      name: users.name,
      method: studentVerifications.method,
      status: studentVerifications.status,
      documentType: studentVerifications.documentType,
      verifiedAt: studentVerifications.verifiedAt,
      reviewedAt: studentVerifications.reviewedAt,
      expiresAt: studentVerifications.expiresAt,
      reviewNote: studentVerifications.reviewNote,
      reviewer: sql<string | null>`(select name from users r where r.id = ${studentVerifications.reviewedBy})`,
    })
    .from(studentVerifications)
    .innerJoin(users, eq(users.id, studentVerifications.userId))
    .where(ne(studentVerifications.status, "pending"))
    .orderBy(desc(sql`coalesce(${studentVerifications.reviewedAt}, ${studentVerifications.verifiedAt})`))
    .limit(limit);
}
