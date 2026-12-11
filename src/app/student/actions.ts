"use server";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import type { PhotoUploadResult } from "@/components/photos/profile-photo-uploader";
import { photoStore } from "@/modules/photos/store";
import { removeStudentPhoto, setStudentPhoto, StudentPhotoError } from "@/modules/students/student-photo";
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

// Profile photo (D-032).
export async function uploadStudentPhoto(form: FormData): Promise<PhotoUploadResult> {
  const me = await requireUser({ roles: ["student"] });
  const store = photoStore();
  if (!store) return { ok: false, error: "Photo uploads aren't set up yet. Please try again later." };
  const file = form.get("photo");
  if (!(file instanceof File)) return { ok: false, error: "Choose a photo to upload." };
  try {
    await setStudentPhoto(getDb(), store, me.id, new Uint8Array(await file.arrayBuffer()));
  } catch (error) {
    if (error instanceof StudentPhotoError) return { ok: false, error: error.message };
    throw error;
  }
  return { ok: true };
}

export async function deleteStudentPhoto() {
  const me = await requireUser({ roles: ["student"] });
  const store = photoStore();
  if (!store) redirect(`/student?error=${encodeURIComponent("Photo storage isn't set up yet.")}`);
  await removeStudentPhoto(getDb(), store, me.id);
  redirect("/student#your-photo");
}
