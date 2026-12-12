import { parseEnv } from "./env";

// Staged opening of the public site (D-079). PUBLIC_SITE_HOSTS lists our public domain
// (studynest.au). On it, two switches decide what visitors can do:
//   - neither on ("info"): marketing pages only, "Register Your Interest" goes to the contact form.
//   - PUBLIC_SIGNUPS=on ("signups"): people can also create an account and confirm their email,
//     but nobody can sign in or use the app there yet.
//   - PUBLIC_LOGIN=on ("open"): the whole app is open on the public domain (full launch).
// The team keeps working on the private Vercel address, which these rules never touch.
// Pages read the switches when they are built, so change them and then redeploy.

export type PublicStage = "info" | "signups" | "open";

/** Marketing pages and files, open at every stage. */
const INFO_PATHS = new Set([
  "/",
  "/about",
  "/careers",
  "/contact",
  "/cookies",
  "/faq",
  "/hosts",
  "/how-it-works",
  "/students",
  "/support",
  "/robots.txt",
  "/sitemap.xml",
  "/icon.svg",
  "/favicon.ico",
  // Our own page-view counter, the uptime check and the signed Stripe webhook.
  "/api/a",
  "/api/health",
  "/api/stripe/webhook",
]);

const INFO_PREFIXES = [
  "/careers/",
  "/_next/",
  "/brand/",
  // Scheduled jobs (need CRON_SECRET) and signed webhooks from outside services.
  "/api/cron/",
  "/api/webhooks/",
];

/** Added once account creation opens: the sign-up page, its API and the email confirmation link. */
const SIGNUP_PATHS = new Set(["/sign-up", "/email-confirmed", "/api/auth/sign-up/email", "/api/auth/verify-email"]);

export type PublicSiteDecision = "allow" | "home" | "not-found";

/** What the public domain does with a path at a stage: serve it, send the visitor home, or 404 (API). */
export function publicSiteDecision(pathname: string, stage: PublicStage = "info"): PublicSiteDecision {
  if (stage === "open") return "allow";
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") || "/" : pathname;
  if (INFO_PATHS.has(path) || INFO_PREFIXES.some((p) => path.startsWith(p))) return "allow";
  if (stage === "signups" && SIGNUP_PATHS.has(path)) return "allow";
  return path === "/api" || path.startsWith("/api/") ? "not-found" : "home";
}

/** True when the request's Host header is one of the public-site hosts (port and case ignored). */
export function isPublicSiteHost(hostHeader: string | null, hosts: readonly string[]): boolean {
  if (!hostHeader || hosts.length === 0) return false;
  const host = hostHeader.trim().toLowerCase().replace(/:\d+$/, "");
  return hosts.includes(host);
}

/** The public-site hosts from the environment, lower case. Empty when the staged opening is off. */
export function publicSiteHosts(source: Record<string, string | undefined> = process.env): string[] {
  return (parseEnv(source).PUBLIC_SITE_HOSTS ?? []).map((h) => h.toLowerCase());
}

/** How far the public site is open. "open" when no public host is set (local, CI, after launch). */
export function publicStage(source: Record<string, string | undefined> = process.env): PublicStage {
  const env = parseEnv(source);
  if (!env.PUBLIC_SITE_HOSTS?.length || env.PUBLIC_LOGIN === "on") return "open";
  return env.PUBLIC_SIGNUPS === "on" ? "signups" : "info";
}

/** Before full launch: room search and sign-in are hidden from public pages. */
export function isPublicLaunch(): boolean {
  return publicStage() !== "open";
}

/** Login cookies (Better Auth, prefix "studynest"); dropped on the public domain until login opens. */
export function isLoginCookie(name: string): boolean {
  return /^(__Secure-|__Host-)?studynest\./.test(name);
}

/**
 * The address search engines and shared links should use: the public domain while it is set,
 * else the app's own address. Links in emails keep using BETTER_AUTH_URL.
 */
export function marketingUrl(appUrl: URL): URL {
  const [host] = publicSiteHosts();
  return host ? new URL(`https://${host}`) : appUrl;
}

/** Where pre-launch calls to action go: the contact form, which lands in Admin > Enquiries. */
export const INTEREST_HREF = "/contact";

/** The main call to action on public pages: register interest, or create an account once that opens. */
export function joinCta(): { href: string; label: string } {
  return publicStage() === "info" ? { href: INTEREST_HREF, label: "Register Your Interest" } : { href: "/sign-up", label: "Create a Free Account" };
}
