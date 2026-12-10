import "server-only";
import { getDb } from "@/db";
import { siteConfig } from "@/lib/site";
import { emailSender } from "@/modules/email/server";
import { newMessageEmail } from "@/modules/email/templates";
import { otherParty } from "./messaging";

/** Emails the other member of an enquiry that there's a new message. Never the message itself; never throws. */
export async function tellOtherMember(conversationId: number, senderId: string, subject: string) {
  try {
    const other = await otherParty(getDb(), conversationId, senderId);
    const send = emailSender("Message alert not sent");
    if (!other || !send) return;
    const url = new URL(`/${other.isHost ? "host" : "student"}/messages/${conversationId}`, siteConfig().url).toString();
    await send(newMessageEmail(other.email, other.name.split(" ")[0] ?? other.name, subject, url));
  } catch (error) {
    console.error("Message alert not sent:", error instanceof Error ? error.message : "send failed");
  }
}
