"use server";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireStaff } from "@/modules/auth/server";
import { setReferenceHidden } from "@/modules/stays/references";
import { hideReview, hideSchema, resolveIssue, resolveSchema, StayError } from "@/modules/stays/stays";

function back(page: string, q: { ok?: string; error?: string }): never {
  redirect(`${page}?${new URLSearchParams(q.ok ? { ok: q.ok } : { error: q.error ?? "" })}`);
}

export async function resolveIssueAction(form: FormData) {
  const me = await requireStaff("messages");
  const parsed = resolveSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) back("/admin/problems", { error: parsed.error.issues[0]!.message });
  try {
    await resolveIssue(getDb(), me, parsed.data);
  } catch (error) {
    if (error instanceof StayError) back("/admin/problems", { error: error.message });
    throw error;
  }
  back("/admin/problems", { ok: "Marked resolved. The person who reported it can see what you wrote." });
}

export async function hideReviewAction(form: FormData) {
  const me = await requireStaff("messages");
  const parsed = hideSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) back("/admin/reviews", { error: parsed.error.issues[0]!.message });
  try {
    await hideReview(getDb(), me, parsed.data);
  } catch (error) {
    if (error instanceof StayError) back("/admin/reviews", { error: error.message });
    throw error;
  }
  back("/admin/reviews", { ok: "Review hidden." });
}

export async function referenceHiddenAction(form: FormData) {
  const me = await requireStaff("messages");
  const id = Number(form.get("referenceId"));
  if (!Number.isInteger(id) || id <= 0) back("/admin/reviews", { error: "That reference wasn't found." });
  const hide = form.get("hide") === "1";
  await setReferenceHidden(getDb(), me.id, id, hide);
  back("/admin/reviews", { ok: hide ? "Reference letter hidden. Its share link no longer works." : "Reference letter shown again." });
}
