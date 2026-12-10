"use server";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { siteConfig } from "@/lib/site";
import { requireUser } from "@/modules/auth/server";
import { emailSender } from "@/modules/email/server";
import { studentDocumentDecisionEmail } from "@/modules/email/templates";
import { photoStore } from "@/modules/photos/store";
import { AffordabilityError, assessmentSchema, recordAssessment } from "@/modules/affordability/affordability";
import { reviewStudentDocument, studentDocReviewSchema, VerificationError } from "@/modules/students/verification";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";

function back(outcome: { ok?: string; error?: string }): never {
  redirect(`/admin/students?${new URLSearchParams(outcome.ok ? { ok: outcome.ok } : { error: outcome.error ?? "" })}`);
}

// Recording the outcome deletes the file (D-019).
export async function decideStudentDocument(form: FormData) {
  const me = await requireUser({ roles: ["staff", "admin"] });
  const parsed = studentDocReviewSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) back({ error: parsed.error.issues[0]!.message });
  let result;
  try {
    result = await reviewStudentDocument(getDb(), photoStore(), me, parsed.data);
  } catch (error) {
    if (error instanceof VerificationError) back({ error: error.message });
    throw error;
  }
  const send = emailSender("Student decision email not sent");
  const [student] = await getDb().select({ email: users.email, name: users.name }).from(users).where(eq(users.id, result.userId));
  if (send && student) {
    const url = new URL(result.accepted ? "/rooms" : "/student/verify", siteConfig().url).toString();
    await send(studentDocumentDecisionEmail(student.email, student.name.split(" ")[0] ?? student.name, result.accepted, parsed.data.note, url)).catch((error: unknown) => {
      console.error("Student decision email not sent:", error instanceof Error ? error.message : "send failed");
    });
  }
  back({ ok: result.accepted ? "Student verified and the file deleted." : "Marked not accepted and the file deleted. The student will see your note." });
}

// Staff affordability check (D-020): saving records the working and deletes the documents.
export async function recordAffordability(form: FormData) {
  const me = await requireUser({ roles: ["staff", "admin"] });
  const studentId = String(form.get("studentId") ?? "");
  const lines: Record<string, string>[] = [];
  for (const [k, v] of form.entries()) {
    const m = /^lines\.(\d{1,2})\.(category|description|amount|frequency)$/.exec(k);
    if (!m) continue;
    (lines[Number(m[1])] ??= {})[m[2]!] = String(v);
  }
  const filled = lines.filter((l) => l && (l.category || l.amount));
  const parsed = assessmentSchema.safeParse({
    studentId,
    lines: filled,
    savings: String(form.get("savings") ?? ""),
    guarantor: String(form.get("guarantor") ?? ""),
    note: String(form.get("note") ?? ""),
  });
  const to = (q: Record<string, string>): never => redirect(`/admin/students/${encodeURIComponent(studentId)}?${new URLSearchParams(q)}`);
  if (!parsed.success) return to({ error: parsed.error.issues[0]!.message });
  let result;
  try {
    result = await recordAssessment(getDb(), photoStore(), me, parsed.data);
  } catch (error) {
    if (error instanceof AffordabilityError) return to({ error: error.message });
    throw error;
  }
  to({ ok: `Check saved${result.documentsDeleted ? ` and ${result.documentsDeleted} document${result.documentsDeleted === 1 ? "" : "s"} deleted` : ""}.` });
}
