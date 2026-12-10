"use server";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { saveStudentSection, STUDENT_SECTIONS, type FieldErrors, type StudentSection } from "@/modules/students/profile";

// Every action re-checks that the signed-in person is a student.

export type StudentFormState = { error: string; fieldErrors?: FieldErrors; values: Record<string, string | string[]>; attempt: number } | null;

export async function saveStudentProfileSection(section: StudentSection, previous: StudentFormState, form: FormData): Promise<StudentFormState> {
  const me = await requireUser({ roles: ["student"] });
  if (!STUDENT_SECTIONS.includes(section)) throw new Error("Unknown section");
  const then = form.get("then") === "continue" ? "continue" : "exit";
  const raw: Record<string, string | string[]> = {};
  for (const [k, v] of form.entries()) {
    if (k.startsWith("$") || k === "then") continue;
    // Checkbox groups send the same name more than once.
    if (k === "accommodationTypes" || k === "accessNeeds") raw[k] = [...((raw[k] as string[] | undefined) ?? []), String(v)];
    else raw[k] = String(v);
  }
  if (section === "needs" && !raw.accommodationTypes) raw.accommodationTypes = [];
  if (section === "living" && !raw.accessNeeds) raw.accessNeeds = [];
  const result = await saveStudentSection(getDb(), me.id, section, raw);
  if (!result.ok) return { error: result.error, fieldErrors: result.fieldErrors, values: raw, attempt: (previous?.attempt ?? 0) + 1 };
  const next = STUDENT_SECTIONS[STUDENT_SECTIONS.indexOf(section) + 1];
  if (then === "continue" && next) redirect(`/student/${next}`);
  redirect(`/student?saved=${section}`);
}
