"use server";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { ProofError, removeProof, uploadProof, uploadSchema } from "@/modules/hosts/property-proofs";
import { photoStore } from "@/modules/photos/store";

export type ProofUploadResult = { ok: true } | { ok: false; error: string };

export async function uploadProofDocument(form: FormData): Promise<ProofUploadResult> {
  const me = await requireUser({ roles: ["host"] });
  const store = photoStore();
  if (!store) return { ok: false, error: "Document uploads aren't set up yet. Please try again later." };
  const parsed = uploadSchema.safeParse({ documentType: form.get("documentType") });
  if (!parsed.success) return { ok: false, error: "Choose what the document is." };
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a file to upload." };
  try {
    await uploadProof(getDb(), store, me.id, parsed.data.documentType, new Uint8Array(await file.arrayBuffer()));
  } catch (error) {
    if (error instanceof ProofError) return { ok: false, error: error.message };
    throw error;
  }
  return { ok: true };
}

export async function removeProofDocument(form: FormData) {
  const me = await requireUser({ roles: ["host"] });
  const store = photoStore();
  const id = Number(form.get("proofId"));
  let message = "";
  if (!store) message = "Document storage isn't set up yet.";
  else if (!Number.isSafeInteger(id) || id <= 0) message = "That document isn't there any more.";
  else {
    try {
      await removeProof(getDb(), store, me.id, id);
    } catch (error) {
      if (!(error instanceof ProofError)) throw error;
      message = error.message;
    }
  }
  redirect(`/host/permission${message ? `?error=${encodeURIComponent(message)}` : "?removed=1"}#documents`);
}
