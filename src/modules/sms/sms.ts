// Text messages (sign-in codes). Twilio is the provider (approved by Hayden 11 Dec 2026);
// the rest of the app only sees `SendSms`, so another provider can be swapped in.
export type SendSms = (to: string, body: string) => Promise<void>;

export class SmsError extends Error {}

/** Australian mobiles only: 04xx xxx xxx, 4xx xxx xxx or +61 4xx xxx xxx, returned as +614xxxxxxxx. */
export function normaliseAuMobile(input: string): string | null {
  const digits = input.replace(/[\s()-]/g, "");
  const m = /^(?:\+?61|0)?(4\d{8})$/.exec(digits);
  return m ? `+61${m[1]}` : null;
}

/** "+61412345678" -> "04•• ••• 678", for showing which phone a code went to. */
export function maskPhone(e164: string): string {
  return `04•• ••• ${e164.slice(-3)}`;
}

export type TwilioConfig = { accountSid: string; authToken: string; from: string };

export function twilioSender(config: TwilioConfig, fetchImpl: typeof fetch = fetch): SendSms {
  return async (to, body) => {
    const res = await fetchImpl(`https://api.twilio.com/2010-04-01/Accounts/${config.accountSid}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${config.accountSid}:${config.authToken}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ To: to, From: config.from, Body: body }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      // Twilio's error code only; never log the phone number or the message.
      const code = await res.json().then((j: { code?: number }) => j.code, () => undefined);
      throw new SmsError(`Text message not sent (HTTP ${res.status}${code ? `, Twilio ${code}` : ""})`);
    }
  };
}
