"use server";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { siteConfig } from "@/lib/site";
import { requireUser } from "@/modules/auth/server";
import { emailSender } from "@/modules/email/server";
import { newMessageEmail } from "@/modules/email/templates";
import {
  MessagingError,
  replySchema,
  resolveReport,
  sendMessage,
  setConversationStatus,
  supportRecipient,
} from "@/modules/messaging/messaging";
import type { ComposeState } from "@/components/messages/compose-form";

// Team side of messaging. Every action re-checks the staff role on the server.
// Emails say there's a new message and link to it; they never quote it.

const staff = () => requireUser({ roles: ["staff", "admin"] });

export async function replyAsTeam(previous: ComposeState, form: FormData): Promise<ComposeState> {
  const me = await staff();
  const id = Number(form.get("conversationId"));
  const input = { body: String(form.get("body") ?? "") };
  const fail = (error: string): ComposeState => ({ error, values: input, attempt: (previous?.attempt ?? 0) + 1 });
  const parsed = replySchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]!.message);
  const db = getDb();
  try {
    await sendMessage(db, me, id, parsed.data.body);
  } catch (error) {
    if (error instanceof MessagingError) return fail(error.message);
    throw error;
  }
  const to = await supportRecipient(db, id);
  const send = to && emailSender("New message email not sent");
  if (to && send) {
    const url = new URL(to.path, siteConfig().url).toString();
    await send(newMessageEmail(to.email, to.name, to.subject, url)).catch((error: unknown) => {
      console.error("New message email not sent:", error instanceof Error ? error.message : "send failed");
    });
  }
  redirect(`/admin/messages/${id}?ok=${encodeURIComponent("Reply sent.")}`);
}

export async function changeConversationStatus(form: FormData) {
  const me = await staff();
  const id = Number(form.get("conversationId"));
  const status = form.get("status") === "closed" ? "closed" : "open";
  let message: string;
  try {
    await setConversationStatus(getDb(), me, id, status);
    message = `ok=${encodeURIComponent(status === "closed" ? "Conversation closed." : "Conversation reopened.")}`;
  } catch (error) {
    if (!(error instanceof MessagingError)) throw error;
    message = `error=${encodeURIComponent(error.message)}`;
  }
  redirect(`/admin/messages/${id}?${message}`);
}

export async function decideReport(form: FormData) {
  const me = await staff();
  const hide = form.get("decision") === "hide";
  let message: string;
  try {
    await resolveReport(getDb(), me, Number(form.get("reportId")), hide);
    message = `ok=${encodeURIComponent(hide ? "Message hidden. It stays on record for the team." : "Report dismissed.")}`;
  } catch (error) {
    if (!(error instanceof MessagingError)) throw error;
    message = `error=${encodeURIComponent(error.message)}`;
  }
  redirect(`/admin/messages/reports?${message}`);
}
