"use server";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { siteConfig } from "@/lib/site";
import { ApplicationError, decideApplication, decisionSchema } from "@/modules/applications/applications";
import { requireUser } from "@/modules/auth/server";
import { emailSender } from "@/modules/email/server";
import { applicationDecisionEmail } from "@/modules/email/templates";

export async function decideApplicationAction(form: FormData) {
  const me = await requireUser({ roles: ["host"] });
  const id = String(form.get("applicationId") ?? "");
  const parsed = decisionSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) redirect(`/host/applications/${encodeURIComponent(id)}?error=${encodeURIComponent(parsed.error.issues[0]!.message)}`);
  let out;
  try {
    out = await decideApplication(getDb(), me.id, parsed.data);
  } catch (error) {
    if (error instanceof ApplicationError) redirect(`/host/applications/${parsed.data.applicationId}?error=${encodeURIComponent(error.message)}`);
    throw error;
  }
  const send = emailSender("Application decision email not sent");
  const [student] = await getDb().select({ email: users.email, name: users.name }).from(users).where(eq(users.id, out.studentId));
  if (send && student) {
    const url = new URL("/student/applications", siteConfig().url).toString();
    await send(applicationDecisionEmail(student.email, student.name.split(" ")[0] ?? student.name, out.title ?? "a room", out.status === "shortlisted", url)).catch((error: unknown) => {
      console.error("Application decision email not sent:", error instanceof Error ? error.message : "send failed");
    });
  }
  redirect(`/host/applications/${parsed.data.applicationId}?done=${out.status}`);
}
