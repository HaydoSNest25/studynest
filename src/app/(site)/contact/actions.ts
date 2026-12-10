"use server";
import { getDb } from "@/db";
import { authEnv, parseEnv } from "@/lib/env";
import { createEmailSender } from "@/modules/email/send-email";
import { submitEnquiry, type EnquiryResult, type Notifier } from "@/modules/enquiries/enquiries";

function notifier(): Notifier | undefined {
  const env = parseEnv(process.env);
  if (!env.CONTACT_NOTIFY_EMAIL) return undefined;
  try {
    return { to: env.CONTACT_NOTIFY_EMAIL, send: createEmailSender(authEnv(env)) };
  } catch {
    return undefined; // email not configured; the enquiry is still saved
  }
}

export async function sendEnquiry(_previous: EnquiryResult | null, form: FormData): Promise<EnquiryResult> {
  // Hidden field that people never see or fill in; bots usually do. Pretend it worked.
  if (form.get("website")) return { ok: true };
  return submitEnquiry(
    getDb(),
    {
      topic: form.get("topic") ?? "",
      name: form.get("name") ?? "",
      email: form.get("email") ?? "",
      phone: form.get("phone") ?? "",
      town: form.get("town") ?? "",
      message: form.get("message") ?? "",
    },
    notifier(),
  );
}
