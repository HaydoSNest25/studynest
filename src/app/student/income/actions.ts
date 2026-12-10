"use server";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { AffordabilityError, incomeUploadSchema, removeIncomeDocument, uploadIncomeDocument } from "@/modules/affordability/affordability";
import { requireUser } from "@/modules/auth/server";
import { photoStore } from "@/modules/photos/store";

export type IncomeUploadResult = { ok: true } | { ok: false; error: string };

export async function uploadIncomeDoc(form: FormData): Promise<IncomeUploadResult> {
  const me = await requireUser({ roles: ["student"] });
  const store = photoStore();
  if (!store) return { ok: false, error: "Document uploads aren't set up yet. Please try again later." };
  const parsed = incomeUploadSchema.safeParse({ documentType: form.get("documentType") });
  if (!parsed.success) return { ok: false, error: "Choose what the document is." };
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a file to upload." };
  try {
    await uploadIncomeDocument(getDb(), store, me.id, parsed.data.documentType, new Uint8Array(await file.arrayBuffer()));
  } catch (error) {
    if (error instanceof AffordabilityError) return { ok: false, error: error.message };
    throw error;
  }
  return { ok: true };
}

export async function removeIncomeDoc(form: FormData) {
  const me = await requireUser({ roles: ["student"] });
  const store = photoStore();
  const id = Number(form.get("documentId"));
  let message = "";
  if (!store) message = "Document storage isn't set up yet.";
  else if (!Number.isSafeInteger(id) || id <= 0) message = "That document isn't there any more.";
  else {
    try {
      await removeIncomeDocument(getDb(), store, me.id, id);
    } catch (error) {
      if (!(error instanceof AffordabilityError)) throw error;
      message = error.message;
    }
  }
  redirect(`/student/income?${message ? `error=${encodeURIComponent(message)}` : "removed=1"}`);
}
