// access: the daily scheduled job. No user; it needs the CRON_SECRET bearer token (D-035).
import { timingSafeEqual } from "node:crypto";
import { getDb } from "@/db";
import { parseEnv } from "@/lib/env";
import { siteConfig } from "@/lib/site";
import { emailSender } from "@/modules/email/server";
import { sendReminders } from "@/modules/reminders/reminders";
import { finishStays } from "@/modules/stays/stays";

function authorised(header: string | null, secret: string) {
  const given = Buffer.from(header ?? "");
  const wanted = Buffer.from(`Bearer ${secret}`);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

export async function GET(request: Request) {
  const secret = parseEnv(process.env).CRON_SECRET;
  if (!secret) return Response.json({ error: "CRON_SECRET is not set" }, { status: 503 });
  if (!authorised(request.headers.get("authorization"), secret)) return new Response("Unauthorized", { status: 401 });
  const db = getDb();
  await finishStays(db);
  const send = emailSender("Reminder emails not sent");
  const reminders = send ? await sendReminders(db, send, siteConfig().url.toString()) : { sent: 0, failed: 0 };
  console.info(`Daily job: ${reminders.sent} reminders sent, ${reminders.failed} failed`);
  return Response.json({ ok: true, reminders });
}
