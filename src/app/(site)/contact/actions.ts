"use server";
import { getDb } from "@/db";
import { teamNotifier } from "@/modules/email/server";
import { signMeta } from "@/modules/agreements/server";
import { submitEnquiry, type EnquiryResult } from "@/modules/enquiries/enquiries";
import { allow, LIMITS } from "@/modules/security/limits";
import { CAPTCHA_FIELD, verifyCaptcha } from "@/modules/security/captcha";
import { captchaSecret, parseEnv } from "@/lib/env";

// The enquiry is always saved. If the team can't be emailed, the server logs say so.
export async function sendEnquiry(_previous: EnquiryResult | null, form: FormData): Promise<EnquiryResult> {
  // Hidden field that people never see or fill in; bots usually do. Pretend it worked.
  if (form.get("website")) return { ok: true };
  // A few enquiries an hour from one address is plenty; more is usually a bot.
  const { ip } = await signMeta();
  if (ip && !(await allow(getDb(), "contact", ip))) return { ok: false, error: LIMITS.contact.message };
  // The "I'm a person" check (D-031), when switched on.
  const env = parseEnv(process.env);
  const secret = captchaSecret(env);
  if (secret) {
    const hostname = env.BETTER_AUTH_URL ? new URL(env.BETTER_AUTH_URL).hostname : undefined;
    const passed = await verifyCaptcha(String(form.get(CAPTCHA_FIELD) ?? ""), ip, { secret, hostname });
    if (!passed) return { ok: false, error: "We couldn't confirm you're a person. Please tick the check box again." };
  }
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
    teamNotifier("Enquiry email not sent"),
  );
}
