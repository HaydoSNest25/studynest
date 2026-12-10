"use server";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { siteConfig } from "@/lib/site";
import { AgreementError, declineOffer, makeOffer, offerSchema, signAsStudent, signSchema, withdrawOffer } from "@/modules/agreements/agreements";
import { signMeta } from "@/modules/agreements/server";
import { BookingError } from "@/modules/bookings/bookings";
import { requireUser } from "@/modules/auth/server";
import { emailSender } from "@/modules/email/server";
import { agreementSignedEmail, offerEmail } from "@/modules/email/templates";

const first = (name: string) => name.split(" ")[0] ?? name;

async function notify(userId: string, build: (email: string, name: string) => Parameters<NonNullable<ReturnType<typeof emailSender>>>[0]) {
  const send = emailSender("Agreement email not sent");
  const [u] = await getDb().select({ email: users.email, name: users.name }).from(users).where(eq(users.id, userId));
  if (!send || !u) return;
  await send(build(u.email, first(u.name))).catch((error: unknown) => console.error("Agreement email not sent:", error instanceof Error ? error.message : "send failed"));
}

export async function makeOfferAction(form: FormData) {
  const me = await requireUser({ roles: ["host"] });
  const appId = String(form.get("applicationId") ?? "");
  const back = (error: string): never => redirect(`/host/applications/${encodeURIComponent(appId)}?error=${encodeURIComponent(error)}#offer`);
  const parsed = offerSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return back(parsed.error.issues[0]!.message);
  let out;
  try {
    out = await makeOffer(getDb(), me.id, parsed.data, await signMeta());
  } catch (error) {
    if (error instanceof AgreementError) return back(error.message);
    throw error;
  }
  const url = new URL(`/agreements/${out.agreement.id}`, siteConfig().url).toString();
  await notify(out.studentId, (email, name) => offerEmail(email, name, out.title, url));
  redirect(`/agreements/${out.agreement.id}?sent=1`);
}

export async function signAction(form: FormData) {
  const me = await requireUser({ roles: ["student"] });
  const id = String(form.get("agreementId") ?? "");
  const back = (q: string): never => redirect(`/agreements/${encodeURIComponent(id)}?${q}`);
  const parsed = signSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return back(`error=${encodeURIComponent(parsed.error.issues[0]!.message)}#sign`);
  let out;
  try {
    out = await signAsStudent(getDb(), me.id, parsed.data, await signMeta());
  } catch (error) {
    if (error instanceof AgreementError || error instanceof BookingError) return back(`error=${encodeURIComponent(error.message)}#sign`);
    throw error;
  }
  const url = new URL(`/agreements/${out.agreementId}`, siteConfig().url).toString();
  const title = out.title;
  await notify(out.hostId, (email, name) => agreementSignedEmail(email, name, title, url));
  await notify(me.id, (email, name) => agreementSignedEmail(email, name, title, url));
  back("signed=1");
}

export async function declineAction(form: FormData) {
  const me = await requireUser({ roles: ["student"] });
  const id = Number(form.get("agreementId"));
  try {
    await declineOffer(getDb(), me.id, id);
  } catch (error) {
    if (error instanceof AgreementError) redirect(`/agreements/${id}?error=${encodeURIComponent(error.message)}`);
    throw error;
  }
  redirect("/student/applications?declinedOffer=1");
}

export async function withdrawOfferAction(form: FormData) {
  const me = await requireUser({ roles: ["host"] });
  const id = Number(form.get("agreementId"));
  try {
    await withdrawOffer(getDb(), me.id, id);
  } catch (error) {
    if (error instanceof AgreementError) redirect(`/agreements/${id}?error=${encodeURIComponent(error.message)}`);
    throw error;
  }
  redirect(`/agreements/${id}?withdrawn=1`);
}
