import { isIP } from "node:net";
import { COMPANY } from "./company";
import { z } from "zod";

// One IP address or CIDR range, e.g. "10.0.1.5" or "10.0.1.0/24".
function isIpOrCidr(value: string): boolean {
  const [ip, bits, extra] = value.split("/");
  const version = isIP(ip);
  if (!version || extra !== undefined) return false;
  if (bits === undefined) return true;
  if (!/^\d{1,3}$/.test(bits)) return false;
  return Number(bits) <= (version === 4 ? 32 : 128);
}

const commaList = z
  .string()
  .transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean));

// All configuration comes from environment variables and is validated at startup,
// so a missing or malformed secret fails loudly instead of misbehaving later.
// Add new variables here and to .env.example together.
const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.url().optional(),
  // Signs session cookies and encrypts authenticator secrets. 32+ random characters.
  BETTER_AUTH_SECRET: z.string().min(32).optional(),
  // The site's public address, e.g. https://studynest.au. Links in emails use it.
  BETTER_AUTH_URL: z.url().optional(),
  // Sender shown on emails, e.g. "StudyNest <no-reply@studynest.au>".
  EMAIL_FROM: z.string().min(3).optional(),
  // Resend API key (sending only). Without it, emails are printed to the server
  // console, which is allowed only when the site runs on localhost.
  RESEND_API_KEY: z.string().startsWith("re_").optional(),
  // Where new contact-form enquiries are announced by email. Optional: enquiries
  // are always saved in the database either way.
  CONTACT_NOTIFY_EMAIL: z.email().optional(),
  // Search engines may list the site only when this is exactly "true" (at launch).
  SITE_INDEXABLE: z.enum(["true", "false"]).default("false"),
  // Pre-launch public site (D-079): comma-separated domains, e.g. "studynest.au,www.studynest.au".
  // Visitors on these see only the marketing pages; sign-in and the app stay on the private
  // Vercel address. Unset at launch.
  PUBLIC_SITE_HOSTS: commaList
    .refine((list) => list.every((h) => /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(h)), "must be domain names like studynest.au")
    .optional(),
  // Staged opening on those domains (D-079): "on" opens account creation (early January), then
  // login and the whole app (full launch). Both off by default. Redeploy after changing.
  PUBLIC_SIGNUPS: z.enum(["on", "off"]).default("off"),
  PUBLIC_LOGIN: z.enum(["on", "off"]).default("off"),
  // Other addresses allowed to sign in besides BETTER_AUTH_URL, comma-separated, e.g. the private
  // Vercel address once BETTER_AUTH_URL moves to https://studynest.au for sign-ups.
  AUTH_EXTRA_ORIGINS: commaList
    .refine((list) => list.every((u) => /^https:\/\/[a-z0-9.-]+$/i.test(u) || /^http:\/\/localhost(:\d+)?$/.test(u)), "must be addresses like https://example.vercel.app")
    .optional(),
  // Private photo storage (Vercel Blob). On Vercel, connecting the store to the
  // project sets BLOB_STORE_ID and the app signs in automatically (OIDC); a
  // BLOB_READ_WRITE_TOKEN is only needed when running elsewhere.
  BLOB_STORE_ID: z.string().min(1).optional(),
  BLOB_READ_WRITE_TOKEN: z.string().startsWith("vercel_blob_rw_").optional(),
  // Stripe secret key for host payout setup (Stripe Connect). TEST MODE ONLY: a
  // live key is refused until a lawyer confirms the licence position (D-010).
  // A restricted test key (rk_test_) with Connect account write access also works.
  STRIPE_SECRET_KEY: z
    .string()
    .trim()
    .regex(/^(sk|rk)_test_[A-Za-z0-9]+$/, "must be a Stripe TEST key (sk_test_ or rk_test_)")
    .optional(),
  // Stripe webhook signing secrets (D-063). One for events on StudyNest's own account
  // (featured rooms), one for Connect events from hosts' accounts (rent). Optional:
  // without them the daily job and the return page still confirm payments.
  STRIPE_WEBHOOK_SECRET: z.string().trim().regex(/^whsec_[A-Za-z0-9]+$/, "must be a Stripe webhook signing secret (whsec_)").optional(),
  STRIPE_CONNECT_WEBHOOK_SECRET: z.string().trim().regex(/^whsec_[A-Za-z0-9]+$/, "must be a Stripe webhook signing secret (whsec_)").optional(),
  // Google Maps (D-013; capped at the free tier with daily quotas in Google
  // Cloud). The server key is for Geocoding only; the browser key is restricted to
  // our website and shows maps. Without them, maps are hidden.
  GOOGLE_MAPS_SERVER_KEY: z.string().trim().regex(/^AIza[\w-]{30,}$/, "must be a Google API key").optional(),
  NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY: z.string().trim().regex(/^AIza[\w-]{30,}$/, "must be a Google API key").optional(),
  // Real travel times through Google Routes API with the server key (D-053, approved
  // by Hayden for the free tier only). Off unless "on"; our own estimates are used
  // otherwise. Daily element cap keeps monthly use under the free 10,000.
  GOOGLE_ROUTES: z.enum(["on", "off"]).default("off"),
  GOOGLE_ROUTES_DAILY_CAP: z.coerce.number().int().min(0).max(320).default(300),
  // Who issues receipts to hosts. The ABN is printed on every receipt once set;
  // spaces are fine ("12 345 678 901"). Both are public business details.
  BUSINESS_LEGAL_NAME: z.string().trim().min(2).max(120).default(COMPANY.legalName),
  BUSINESS_ABN: z
    .string()
    .transform((v) => v.replace(/\s/g, ""))
    .refine(isValidAbn, "must be a valid 11-digit ABN")
    .default(COMPANY.abn),
  // How hosts pay StudyNest's fee invoices (rent paid by bank transfer or Centrepay),
  // printed on each invoice, e.g. "StudyNest Pty Ltd, BSB 062-000, account 1234 5678".
  // Not secret. Without it, invoices say our team will send payment details.
  FEE_INVOICE_PAY_TO: z.string().trim().min(10).max(200).optional(),
  // Text-message sign-in codes through Twilio (approved by Hayden 11 Dec 2026). All three
  // or none. TWILIO_FROM is a Twilio number (+61...) or a registered sender name such as
  // "StudyNest" (letters and digits, up to 11). Without them, text codes are simply not offered.
  TWILIO_ACCOUNT_SID: z.string().regex(/^AC[0-9a-f]{32}$/, "must look like AC followed by 32 hex characters").optional(),
  TWILIO_AUTH_TOKEN: z.string().min(16).optional(),
  TWILIO_FROM: z
    .string()
    .trim()
    .regex(/^(\+[1-9]\d{6,14}|[A-Za-z0-9 ]{1,11})$/, "must be a +61 number or a sender name of up to 11 letters")
    .optional(),
  // National Crime Check police checks (D-076, provider approved by Hayden 10 Dec 2026).
  // The API key and secret from NCC's integration dashboard (use a TEST MODE key until
  // launch), sent with HTTP Basic auth. NCC_WEBHOOK_TOKEN is a long random value we make
  // up and enter in NCC's webhook "Authorization header" setting, so we know a webhook
  // really came from NCC. All three or none: without them staff record checks by hand.
  NCC_API_KEY: z.string().trim().min(8).optional(),
  NCC_API_SECRET: z.string().trim().min(8).optional(),
  NCC_WEBHOOK_TOKEN: z.string().trim().min(24, "must be at least 24 characters").optional(),
  // The check type NCC's account manager set up for us (e.g. EMPLOYMENT or VOLUNTEER).
  NCC_CHECK_TYPE: z.string().trim().regex(/^[A-Z_]{3,40}$/, "must be an NCC check type in capitals").default("EMPLOYMENT"),
  // Cloudflare Turnstile CAPTCHA (free) on sign-up, password reset and the contact form.
  // Both or neither. Without them those forms rely on rate limits and the hidden-field trap.
  // The site key is public (shown in the page); the secret key stays on the server.
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: z.string().trim().regex(/^[0-9a-zA-Z_-]{10,}$/, "must be a Turnstile site key").optional(),
  TURNSTILE_SECRET_KEY: z.string().trim().min(10).optional(),
  // Refuse passwords found in known data breaches (D-063), using Have I Been Pwned's
  // k-anonymity check: only the first 5 characters of the password's SHA-1 hash leave
  // the server, never the password. "auto": on everywhere except localhost.
  PASSWORD_BREACH_CHECK: z.enum(["auto", "on", "off"]).default("auto"),
  // Secret the daily scheduled job (reminders, finishing stays) must present. Vercel sends it
  // automatically from the CRON_SECRET variable. Without it the job refuses to run.
  CRON_SECRET: z.string().min(16).optional(),
  // Which request header holds the visitor's real IP address, for login rate
  // limits. Only name a header that your own proxy sets and overwrites.
  // Vercel and most proxies: x-forwarded-for (the default).
  AUTH_IP_HEADER: z
    .string()
    .regex(/^[a-z0-9-]+$/i)
    .transform((v) => v.toLowerCase())
    .default("x-forwarded-for"),
  // Comma-separated IP addresses or ranges of our own proxies (e.g. the AWS load
  // balancer's subnet). Needed only when the header holds a chain of addresses.
  AUTH_TRUSTED_PROXIES: commaList
    .refine((list) => list.every(isIpOrCidr), "must be IP addresses or CIDR ranges")
    .optional(),
});

export type Env = z.infer<typeof envSchema>;

/** The ATO's ABN check: subtract 1 from the first digit, weight, and the sum must divide by 89. */
export function isValidAbn(abn: string): boolean {
  if (!/^\d{11}$/.test(abn)) return false;
  const weights = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19];
  const digits = abn.split("").map(Number);
  digits[0]! -= 1;
  return digits.reduce((sum, d, i) => sum + d * weights[i]!, 0) % 89 === 0;
}

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const fields = result.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Invalid environment configuration: ${fields}`);
  }
  return result.data;
}

export type AuthEnv = {
  databaseUrl: string;
  secret: string;
  baseUrl: string;
  emailFrom: string;
  email: { transport: "resend"; apiKey: string } | { transport: "console" };
  ipAddress: { headers: string[]; trustedProxies?: string[] };
  /** Addresses besides baseUrl that may call the login API (D-079). */
  extraOrigins?: string[];
  /** Turnstile secret, when CAPTCHA is switched on. */
  captchaSecret?: string;
  /** Refuse breached passwords (Have I Been Pwned range check). */
  breachCheck?: boolean;
};

function isLocalhost(url: string): boolean {
  const host = new URL(url).hostname;
  return host === "localhost" || host === "127.0.0.1";
}

/** The Turnstile secret, only when both keys are set (one without the other would lock people out). */
export function captchaSecret(env: Env): string | undefined {
  return env.NEXT_PUBLIC_TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY ? env.TURNSTILE_SECRET_KEY : undefined;
}

// Everything logins need, checked together. Called the first time a page or
// request needs the auth system, not at build time.
export function authEnv(env: Env): AuthEnv {
  const missing = (["DATABASE_URL", "BETTER_AUTH_SECRET", "BETTER_AUTH_URL", "EMAIL_FROM"] as const).filter(
    (k) => !env[k],
  );
  if (missing.length) {
    throw new Error(`Logins are not configured. Missing: ${missing.join(", ")}`);
  }
  const baseUrl = env.BETTER_AUTH_URL!;
  const local = isLocalhost(baseUrl);
  if (!local && new URL(baseUrl).protocol !== "https:") {
    throw new Error("BETTER_AUTH_URL must use https outside localhost");
  }
  if (!env.RESEND_API_KEY && !local) {
    // Printing sign-in links to server logs is only safe on a developer's machine.
    throw new Error("RESEND_API_KEY is required when the site is not on localhost");
  }
  return {
    databaseUrl: env.DATABASE_URL!,
    secret: env.BETTER_AUTH_SECRET!,
    baseUrl,
    emailFrom: env.EMAIL_FROM!,
    email: env.RESEND_API_KEY ? { transport: "resend", apiKey: env.RESEND_API_KEY } : { transport: "console" },
    ...(captchaSecret(env) ? { captchaSecret: captchaSecret(env) } : {}),
    breachCheck: env.PASSWORD_BREACH_CHECK === "on" || (env.PASSWORD_BREACH_CHECK === "auto" && !local),
    ipAddress: {
      headers: [env.AUTH_IP_HEADER],
      ...(env.AUTH_TRUSTED_PROXIES?.length ? { trustedProxies: env.AUTH_TRUSTED_PROXIES } : {}),
    },
    ...(env.AUTH_EXTRA_ORIGINS?.length ? { extraOrigins: env.AUTH_EXTRA_ORIGINS } : {}),
  };
}
