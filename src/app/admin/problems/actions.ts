"use server";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { hideReview, hideSchema, resolveIssue, resolveSchema, StayError } from "@/modules/stays/stays";

function back(page: string, q: { ok?: string; error?: string }): never {
  redirect(`${page}?${new URLSearchParams(q.ok ? { ok: q.ok } : { error: q.error ?? "" })}`);
}

export async function resolveIssueAction(form: FormData) {
  const me = await requireUser({ roles: ["staff", "admin"] });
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
  const me = await requireUser({ roles: ["staff", "admin"] });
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
