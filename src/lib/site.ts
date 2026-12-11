import { parseEnv } from "./env";

// Public address and search-engine visibility. While the site is private
// (SITE_INDEXABLE unset), every page tells search engines not to list it.
export function siteConfig() {
  const env = parseEnv(process.env);
  return {
    url: new URL(env.BETTER_AUTH_URL ?? "http://localhost:3000"),
    indexable: env.SITE_INDEXABLE === "true",
  };
}

export const PUBLIC_PAGES = ["/", "/hosts", "/students", "/how-it-works", "/faq", "/contact", "/rooms", "/about", "/careers", "/support"] as const;
