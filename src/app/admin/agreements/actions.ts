"use server";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { AgreementError, approveSchema, approveTemplate } from "@/modules/agreements/agreements";
import { requireUser } from "@/modules/auth/server";

function back(q: { ok?: string; error?: string }): never {
  redirect(`/admin/agreements?${new URLSearchParams(q.ok ? { ok: q.ok } : { error: q.error ?? "" })}`);
}

// Records that a lawyer approved a version of the wording. Admin only; can't be undone.
export async function approveTemplateAction(form: FormData) {
  const me = await requireUser({ roles: ["admin"] });
  const parsed = approveSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) back({ error: parsed.error.issues[0]!.message });
  try {
    await approveTemplate(getDb(), me, parsed.data);
  } catch (error) {
    if (error instanceof AgreementError) back({ error: error.message });
    throw error;
  }
  back({ ok: "Marked as lawyer approved. New agreements from this version won't show the draft warning." });
}
