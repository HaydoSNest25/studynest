import "server-only";
import { parseEnv } from "@/lib/env";
import { twilioSender, type SendSms } from "./sms";

/** The text-message sender, or undefined when Twilio isn't set up (text codes are then not offered). */
export function smsSender(): SendSms | undefined {
  let env;
  try {
    env = parseEnv(process.env);
  } catch {
    return undefined;
  }
  if (!env.TWILIO_ACCOUNT_SID || !env.TWILIO_AUTH_TOKEN || !env.TWILIO_FROM) return undefined;
  return twilioSender({ accountSid: env.TWILIO_ACCOUNT_SID, authToken: env.TWILIO_AUTH_TOKEN, from: env.TWILIO_FROM });
}
