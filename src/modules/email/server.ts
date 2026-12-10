import "server-only";
import { authEnv, parseEnv } from "@/lib/env";
import { createEmailSender, type SendEmail } from "./send-email";

// Email helpers for server actions. They never throw: a missing or broken email
// setting is logged loudly (setting names only, never values) and the caller
// carries on, because the database record is what matters.

function log(what: string, error: unknown) {
  console.error(`${what}:`, error instanceof Error ? error.message : "email not configured");
}

export function emailSender(what = "Email not sent"): SendEmail | undefined {
  try {
    return createEmailSender(authEnv(parseEnv(process.env)));
  } catch (error) {
    log(what, error);
    return undefined;
  }
}

// The StudyNest team inbox (CONTACT_NOTIFY_EMAIL) plus a sender for it.
export function teamNotifier(what = "Team email not sent"): { to: string; send: SendEmail } | undefined {
  let env;
  try {
    env = parseEnv(process.env);
  } catch (error) {
    log(what, error);
    return undefined;
  }
  if (!env.CONTACT_NOTIFY_EMAIL) {
    console.warn(`${what}: CONTACT_NOTIFY_EMAIL is not set for this deployment.`);
    return undefined;
  }
  const send = emailSender(what);
  return send ? { to: env.CONTACT_NOTIFY_EMAIL, send } : undefined;
}
