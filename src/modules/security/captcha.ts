// CAPTCHA (D-031): Cloudflare Turnstile, free, mostly invisible to people.
// Better Auth checks it on sign-up and password resets; the contact form checks it here.

/** Better Auth paths that need a CAPTCHA answer when it's switched on. */
export const CAPTCHA_ENDPOINTS = ["/sign-up/email", "/request-password-reset"] as const;
/** Header Better Auth reads the answer from. */
export const CAPTCHA_HEADER = "x-captcha-response";
/** Form field Turnstile fills in by itself when its box sits inside a form. */
export const CAPTCHA_FIELD = "cf-turnstile-response";

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export type CaptchaCheck = { secret: string; hostname?: string; fetchImpl?: typeof fetch };

/**
 * True when Cloudflare confirms the answer. If Cloudflare can't be reached the answer is
 * treated as failed, so a bot can't get through by an outage; people can simply try again.
 */
export async function verifyCaptcha(token: string, ip: string | null, { secret, hostname, fetchImpl = fetch }: CaptchaCheck): Promise<boolean> {
  if (!token || token.length > 2048) return false;
  try {
    const response = await fetchImpl(VERIFY_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ secret, response: token, ...(ip ? { remoteip: ip } : {}) }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return false;
    const data = (await response.json()) as { success?: boolean; hostname?: string };
    if (!data.success) return false;
    return !hostname || data.hostname === hostname;
  } catch {
    return false;
  }
}
