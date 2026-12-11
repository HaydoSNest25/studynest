"use server";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { siteConfig } from "@/lib/site";
import { requireUser } from "@/modules/auth/server";
import { emailSender } from "@/modules/email/server";
import { escapeHtml } from "@/modules/email/templates";
import { CATEGORY_LABEL, createRequest, createSchema, MaintenanceError, STATUS_LABEL, updateRequest, updateSchema } from "@/modules/maintenance/maintenance";

async function run(form: FormData, work: (userId: string) => Promise<string>) {
  const me = await requireUser();
  const id = String(form.get("bookingId") ?? "");
  let q: string;
  try {
    q = await work(me.id);
  } catch (error) {
    if (error instanceof MaintenanceError) q = `error=${encodeURIComponent(error.message)}`;
    else throw error;
  }
  redirect(`/bookings/${encodeURIComponent(id)}?${q}#repairs`);
}

async function tell(userId: string, subject: string, text: string) {
  const send = emailSender("Repair email not sent");
  const [u] = await getDb().select({ email: users.email, name: users.name }).from(users).where(eq(users.id, userId));
  if (!send || !u) return;
  const first = u.name.split(" ")[0] ?? u.name;
  await send({ to: u.email, subject, text: `Hi ${first},\n\n${text}\n\nStudyNest`, html: `<p>Hi ${escapeHtml(first)},</p><p>${escapeHtml(text)}</p><p>StudyNest</p>` }).catch(() => console.error("Repair email not sent"));
}

export async function logRepairAction(form: FormData) {
  await run(form, async (userId) => {
    const p = createSchema.safeParse(Object.fromEntries(form));
    if (!p.success) throw new MaintenanceError(p.error.issues[0]!.message);
    const r = await createRequest(getDb(), userId, p.data);
    const url = new URL(`/bookings/${r.bookingId}#repairs`, siteConfig().url).toString();
    const urgent = r.urgency === "urgent";
    await tell(r.hostId, `${urgent ? "URGENT repair" : "Repair"} logged by your student`, `Your student has logged a${urgent ? "n urgent" : ""} repair: ${CATEGORY_LABEL[r.category]}. As the host, you arrange it. Please let them know you've seen it: ${url}`);
    return "repair=1";
  });
}

export async function updateRepairAction(form: FormData) {
  await run(form, async (userId) => {
    const p = updateSchema.safeParse(Object.fromEntries(form));
    if (!p.success) throw new MaintenanceError(p.error.issues[0]!.message);
    const r = await updateRequest(getDb(), userId, p.data);
    const url = new URL(`/bookings/${r.bookingId}#repairs`, siteConfig().url).toString();
    await tell(r.studentId, `Repair update: ${STATUS_LABEL[r.status]}`, `Your host updated your ${CATEGORY_LABEL[r.category].toLowerCase()} repair to "${STATUS_LABEL[r.status]}".${r.hostNote ? ` Their note: ${r.hostNote}` : ""} See it here: ${url}`);
    return "repaired=1";
  });
}
