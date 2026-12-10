"use server";
import { getDb } from "@/db";
import { authEnv, parseEnv } from "@/lib/env";
import { createEmailSender } from "@/modules/email/send-email";
import { submitEnquiry, type EnquiryResult, type Notifier } from "@/modules/enquiries/enquiries";

// The enquiry is always saved. If the team can't be emailed, say so loudly in the
// server logs (setting names only, never values) so it's noticed straight away.
function notifier(): Notifier | undefined {
  let env;
  try {
    env = parseEnv(process.env);
  } catch (error) {
    console.error("Enquiry email not sent:", error instanceof Error ? error.message : "invalid settings");
    return undefined;
  }
  if (!env.CONTACT_NOTIFY_EMAIL) {
    console.warn("Enquiry email not sent: CONTACT_NOTIFY_EMAIL is not set for this deployment.");
    return undefined;
  }
  try {
    return { to: env.CONTACT_NOTIFY_EMAIL, send: createEmailSender(authEnv(env)) };
  } catch (error) {
    console.error("Enquiry email not sent:", error instanceof Error ? error.message : "email not configured");
    return undefined;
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
