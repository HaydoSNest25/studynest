import { parseEnv } from "./env";

// Pre-launch public site (D-079). While PUBLIC_SITE_HOSTS lists our public domain
// (studynest.au), visitors there see only the marketing pages: no sign-in, sign-up,
// room search or signed-in areas. The team keeps using the private Vercel address,
// which stays behind Vercel Authentication. Unset the variable to open everything at launch.

/** Pages and files a visitor on the public domain may open. Anything else is sent home. */
const OPEN_PATHS = new Set([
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

const OPEN_PREFIXES = [
  "/careers/",
  "/_next/",
  "/brand/",
  // Scheduled jobs (need CRON_SECRET) and signed webhooks from outside services.
  "/api/cron/",
  "/api/webhooks/",
];

export type PublicSiteDecision = "allow" | "home" | "not-found";

/** What the public domain does with a path: serve it, send the visitor home, or 404 (API). */
export function publicSiteDecision(pathname: string): PublicSiteDecision {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") || "/" : pathname;
  if (OPEN_PATHS.has(path) || OPEN_PREFIXES.some((p) => path.startsWith(p))) return "allow";
  return path === "/api" || path.startsWith("/api/") ? "not-found" : "home";
}

/** True when the request's Host header is one of the public-site hosts (port and case ignored). */
export function isPublicSiteHost(hostHeader: string | null, hosts: readonly string[]): boolean {
  if (!hostHeader || hosts.length === 0) return false;
  const host = hostHeader.trim().toLowerCase().replace(/:\d+$/, "");
  return hosts.includes(host);
}

/** The public-site hosts from the environment, lower case. Empty when the mode is off. */
export function publicSiteHosts(source: Record<string, string | undefined> = process.env): string[] {
  return (parseEnv(source).PUBLIC_SITE_HOSTS ?? []).map((h) => h.toLowerCase());
}

/**
 * Pre-launch mode is on: public pages offer "Register Your Interest" instead of sign-up and
 * room search. Read when pages are built, so change PUBLIC_SITE_HOSTS and then redeploy.
 */
export function isPublicLaunch(): boolean {
  return publicSiteHosts().length > 0;
}

/**
 * The address search engines and shared links should use: the public domain while it is set,
 * else the app's own address. Links in emails keep using the app's address (sign-in lives there).
 */
export function marketingUrl(appUrl: URL): URL {
  const [host] = publicSiteHosts();
  return host ? new URL(`https://${host}`) : appUrl;
}

/** Where pre-launch calls to action go: the contact form, which lands in Admin > Enquiries. */
export const INTEREST_HREF = "/contact";
