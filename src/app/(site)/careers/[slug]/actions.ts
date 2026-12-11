"use server";
import { getDb } from "@/db";
import { signMeta } from "@/modules/agreements/server";
import { submitApplication, type ApplyResult } from "@/modules/careers/careers";
import { teamNotifier } from "@/modules/email/server";
import { photoStore } from "@/modules/photos/store";
import { CAPTCHA_FIELD, verifyCaptcha } from "@/modules/security/captcha";
import { allow, LIMITS } from "@/modules/security/limits";
import { captchaSecret, parseEnv } from "@/lib/env";

export async function applyForJob(slug: string, _previous: ApplyResult | null, form: FormData): Promise<ApplyResult> {
  if (form.get("website")) return { ok: true }; // hidden bot trap
  const { ip } = await signMeta();
  if (ip && !(await allow(getDb(), "upload", ip))) return { ok: false, error: LIMITS.upload.message };
  const env = parseEnv(process.env);
  const secret = captchaSecret(env);
  if (secret) {
    const hostname = env.BETTER_AUTH_URL ? new URL(env.BETTER_AUTH_URL).hostname : undefined;
    if (!(await verifyCaptcha(String(form.get(CAPTCHA_FIELD) ?? ""), ip, { secret, hostname }))) {
      return { ok: false, error: "We couldn't confirm you're a person. Please tick the check box again." };
    }
  }
  const store = photoStore();
  if (!store) return { ok: false, error: "Applications can't be received right now. Please try again later, or contact us." };
  const file = form.get("cv");
  const cv = file instanceof File && file.size > 0 ? new Uint8Array(await file.arrayBuffer()) : null;
  return submitApplication(
    getDb(),
    store,
    slug,
    { name: form.get("name") ?? "", email: form.get("email") ?? "", phone: form.get("phone") ?? "", note: form.get("note") ?? "", consent: form.get("consent") ?? "" },
    cv,
    teamNotifier("Job application email not sent"),
  );
}
