"use server";
import { identityClient } from "@/modules/identity/server";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { listings, users } from "@/db/schema";
import { siteConfig } from "@/lib/site";
import { ApplicationError, applyForRoom, applySchema, linkConversation, withdrawApplication } from "@/modules/applications/applications";
import { requireUser } from "@/modules/auth/server";
import { emailSender } from "@/modules/email/server";
import { newApplicationEmail } from "@/modules/email/templates";
import { startEnquiry } from "@/modules/messaging/messaging";

export type ApplyState = { error: string; values: Record<string, string>; attempt: number } | null;

export async function applyForRoomAction(previous: ApplyState, form: FormData): Promise<ApplyState> {
  const me = await requireUser({ roles: ["student"] });
  const values = Object.fromEntries([...form.entries()].filter(([k]) => !k.startsWith("$")).map(([k, v]) => [k, String(v)]));
  const fail = (error: string): ApplyState => ({ error, values, attempt: (previous?.attempt ?? 0) + 1 });
  const parsed = applySchema.safeParse(values);
  if (!parsed.success) return fail(parsed.error.issues[0]!.message);
  const db = getDb();
  let created: Awaited<ReturnType<typeof applyForRoom>>;
  try {
    created = await applyForRoom(db, me, parsed.data, new Date(), { photoId: identityClient() !== null });
  } catch (error) {
    if (error instanceof ApplicationError) return fail(error.message);
    throw error;
  }
  // The application opens (or joins) the conversation with the host, so they can talk.
  const a = created.application;
  const intro = `I've applied to stay from ${a.moveInOn} for ${a.weeks} weeks.\n\n${a.message}`;
  try {
    const convo = await startEnquiry(db, me, a.listingId, intro);
    await linkConversation(db, a.id, convo.conversationId);
  } catch (error) {
    console.error("Application conversation not started:", error instanceof Error ? error.message : "failed");
  }
  const send = emailSender("New application email not sent");
  const [host] = await db.select({ email: users.email, name: users.name }).from(users).innerJoin(listings, eq(listings.hostId, users.id)).where(eq(listings.id, a.listingId));
  if (send && host) {
    const url = new URL(`/host/applications/${a.id}`, siteConfig().url).toString();
    await send(newApplicationEmail(host.email, host.name.split(" ")[0] ?? host.name, me.name.split(" ")[0] ?? "A student", created.title, url)).catch((error: unknown) => {
      console.error("New application email not sent:", error instanceof Error ? error.message : "send failed");
    });
  }
  redirect("/student/applications?sent=1");
}

export async function withdrawApplicationAction(form: FormData) {
  const me = await requireUser({ roles: ["student"] });
  const id = Number(form.get("applicationId"));
  let error = "";
  try {
    if (!Number.isSafeInteger(id) || id <= 0) throw new ApplicationError("That application isn't there any more.");
    await withdrawApplication(getDb(), me.id, id);
  } catch (e) {
    if (!(e instanceof ApplicationError)) throw e;
    error = e.message;
  }
  redirect(`/student/applications?${error ? `error=${encodeURIComponent(error)}` : "withdrawn=1"}`);
}
