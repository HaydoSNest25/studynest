"use server";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { siteConfig } from "@/lib/site";
import { requireUser } from "@/modules/auth/server";
import { teamNotifier } from "@/modules/email/server";
import { teamMessageEmail } from "@/modules/email/templates";
import {
  MessagingError,
  newConversationSchema,
  replySchema,
  reportMessage,
  reportSchema,
  sendMessage,
  enquirySchema,
  startEnquiry,
  startSupportConversation,
} from "@/modules/messaging/messaging";
import { tellOtherMember } from "@/modules/messaging/notify";
import type { ComposeState } from "@/components/messages/compose-form";

// Every action re-checks the signed-in student. Emails never include the message itself.

async function tellTeam(from: string, subject: string, conversationId: number) {
  const team = teamNotifier("Message alert not sent");
  if (!team) return;
  const url = new URL(`/admin/messages/${conversationId}`, siteConfig().url).toString();
  await team.send(teamMessageEmail(team.to, from, subject, url)).catch((error: unknown) => {
    console.error("Message alert not sent:", error instanceof Error ? error.message : "send failed");
  });
}

const values = (form: FormData) => ({ subject: String(form.get("subject") ?? ""), body: String(form.get("body") ?? "") });

export async function startConversation(previous: ComposeState, form: FormData): Promise<ComposeState> {
  const me = await requireUser({ roles: ["student"] });
  const input = values(form);
  const parsed = newConversationSchema.safeParse(input);
  const fail = (error: string): ComposeState => ({ error, values: input, attempt: (previous?.attempt ?? 0) + 1 });
  if (!parsed.success) return fail(parsed.error.issues[0]!.message);
  let id: number;
  try {
    id = (await startSupportConversation(getDb(), me, parsed.data)).id;
  } catch (error) {
    if (error instanceof MessagingError) return fail(error.message);
    throw error;
  }
  await tellTeam(me.name, parsed.data.subject, id);
  redirect(`/student/messages/${id}?sent=1`);
}

export async function replyToConversation(previous: ComposeState, form: FormData): Promise<ComposeState> {
  const me = await requireUser({ roles: ["student"] });
  const id = Number(form.get("conversationId"));
  const input = values(form);
  const parsed = replySchema.safeParse(input);
  const fail = (error: string): ComposeState => ({ error, values: input, attempt: (previous?.attempt ?? 0) + 1 });
  if (!parsed.success) return fail(parsed.error.issues[0]!.message);
  try {
    const { conversation, fromStaff } = await sendMessage(getDb(), me, id, parsed.data.body);
    if (conversation.kind === "support" && !fromStaff) await tellTeam(me.name, conversation.subject, id);
    if (conversation.kind === "enquiry") await tellOtherMember(id, me.id, conversation.subject);
  } catch (error) {
    if (error instanceof MessagingError) return fail(error.message);
    throw error;
  }
  redirect(`/student/messages/${id}?sent=1`);
}

export async function reportFromStudent(form: FormData) {
  const me = await requireUser({ roles: ["student"] });
  const conversationId = Number(form.get("conversationId"));
  const back = (q: string) => redirect(`/student/messages/${conversationId}?${q}`);
  const parsed = reportSchema.safeParse({ reason: form.get("reason") });
  if (!parsed.success) back(`error=${encodeURIComponent(parsed.error.issues[0]!.message)}`);
  try {
    await reportMessage(getDb(), me, Number(form.get("messageId")), parsed.data!.reason);
  } catch (error) {
    if (error instanceof MessagingError) back(`error=${encodeURIComponent(error.message)}`);
    throw error;
  }
  back("reported=1");
}

export async function askHost(previous: ComposeState, form: FormData): Promise<ComposeState> {
  const me = await requireUser({ roles: ["student"] });
  const listingId = Number(form.get("listingId"));
  const input = values(form);
  const parsed = enquirySchema.safeParse(input);
  const fail = (error: string): ComposeState => ({ error, values: input, attempt: (previous?.attempt ?? 0) + 1 });
  if (!parsed.success) return fail(parsed.error.issues[0]!.message);
  if (!Number.isSafeInteger(listingId) || listingId <= 0) return fail("That room isn't available any more.");
  let started: Awaited<ReturnType<typeof startEnquiry>>;
  try {
    started = await startEnquiry(getDb(), me, listingId, parsed.data.body);
  } catch (error) {
    if (error instanceof MessagingError) return fail(error.message);
    throw error;
  }
  await tellOtherMember(started.conversationId, me.id, started.subject);
  redirect(`/student/messages/${started.conversationId}?sent=1`);
}
