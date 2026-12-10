"use server";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { emailSender } from "@/modules/email/server";
import { studentCodeEmail } from "@/modules/email/templates";
import { photoStore } from "@/modules/photos/store";
import {
  confirmEmailCode,
  docUploadSchema,
  removeStudentDocument,
  startEmailCheck,
  uploadStudentDocument,
  VerificationError,
} from "@/modules/students/verification";

const back = (params: Record<string, string>) => redirect(`/student/verify?${new URLSearchParams(params).toString()}`);

export async function sendStudentCode(form: FormData) {
  const me = await requireUser({ roles: ["student"] });
  const send = emailSender("Student code email not sent");
  if (!send) back({ error: "We can't send emails right now. Please upload a document instead, or try later." });
  let sentTo = "";
  try {
    const { email, code } = await startEmailCheck(getDb(), me.id, String(form.get("email") ?? ""));
    await send!(studentCodeEmail(email, me.name.split(" ")[0] ?? me.name, code));
    sentTo = email;
  } catch (error) {
    if (error instanceof VerificationError) back({ error: error.message });
    console.error("Student code email not sent:", error instanceof Error ? error.message : "send failed");
    back({ error: "We couldn't send the email. Check the address and try again." });
  }
  back({ sent: sentTo });
}

export async function checkStudentCode(form: FormData) {
  const me = await requireUser({ roles: ["student"] });
  try {
    await confirmEmailCode(getDb(), me.id, String(form.get("code") ?? ""));
  } catch (error) {
    if (!(error instanceof VerificationError)) throw error;
    back({ error: error.message, sent: String(form.get("sentTo") ?? "") });
  }
  back({ verified: "1" });
}

export type StudentDocUploadResult = { ok: true } | { ok: false; error: string };

export async function uploadStudentDoc(form: FormData): Promise<StudentDocUploadResult> {
  const me = await requireUser({ roles: ["student"] });
  const store = photoStore();
  if (!store) return { ok: false, error: "Document uploads aren't set up yet. Please try again later." };
  const parsed = docUploadSchema.safeParse({ documentType: form.get("documentType") });
  if (!parsed.success) return { ok: false, error: "Choose what the document is." };
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a file to upload." };
  try {
    await uploadStudentDocument(getDb(), store, me.id, parsed.data.documentType, new Uint8Array(await file.arrayBuffer()));
  } catch (error) {
    if (error instanceof VerificationError) return { ok: false, error: error.message };
    throw error;
  }
  return { ok: true };
}

export async function removeStudentDoc(form: FormData) {
  const me = await requireUser({ roles: ["student"] });
  const store = photoStore();
  const id = Number(form.get("verificationId"));
  let message = "";
  if (!store) message = "Document storage isn't set up yet.";
  else if (!Number.isSafeInteger(id) || id <= 0) message = "That document isn't there any more.";
  else {
    try {
      await removeStudentDocument(getDb(), store, me.id, id);
    } catch (error) {
      if (!(error instanceof VerificationError)) throw error;
      message = error.message;
    }
  }
  back(message ? { error: message } : { removed: "1" });
}
