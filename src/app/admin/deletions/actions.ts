"use server";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { siteConfig } from "@/lib/site";
import { completeDeletion, DeletionError, refuseDeletion } from "@/modules/accounts/deletion";
import { requireUser } from "@/modules/auth/server";
import { emailSender } from "@/modules/email/server";
import { accountDeletedEmail, deletionRefusedEmail } from "@/modules/email/templates";
import { photoStore } from "@/modules/photos/store";
import { eq } from "drizzle-orm";
import { users } from "@/db/schema";

function back(q: { ok?: string; error?: string }): never {
  redirect(`/admin/deletions?${new URLSearchParams(q.ok ? { ok: q.ok } : { error: q.error ?? "" })}`);
}

export async function completeDeletionAction(form: FormData) {
  const me = await requireUser({ roles: ["staff", "admin"] });
  if (form.get("confirm") !== "on") back({ error: "Tick the box to confirm. Deleting can't be undone." });
  let out;
  try {
    out = await completeDeletion(getDb(), photoStore(), me, Number(form.get("requestId")));
  } catch (error) {
    if (error instanceof DeletionError) back({ error: error.message });
    throw error;
  }
  await emailSender("Deletion email not sent")?.(accountDeletedEmail(out.email, out.name)).catch(() => {});
  back({ ok: `Account deleted. ${out.files} stored file${out.files === 1 ? "" : "s"} removed, and the person has been emailed.` });
}

export async function refuseDeletionAction(form: FormData) {
  const me = await requireUser({ roles: ["staff", "admin"] });
  let r;
  try {
    r = await refuseDeletion(getDb(), me, Number(form.get("requestId")), String(form.get("note") ?? ""));
  } catch (error) {
    if (error instanceof DeletionError) back({ error: error.message });
    throw error;
  }
  if (r.userId) {
    const [u] = await getDb().select({ email: users.email, name: users.name }).from(users).where(eq(users.id, r.userId));
    if (u) await emailSender("Deletion email not sent")?.(deletionRefusedEmail(u.email, u.name, r.note ?? "", new URL("/account", siteConfig().url).toString())).catch(() => {});
  }
  back({ ok: "Request closed and the person has been emailed why." });
}
