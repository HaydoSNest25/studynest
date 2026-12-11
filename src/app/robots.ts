import type { MetadataRoute } from "next";
import { siteConfig } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  const { url, indexable } = siteConfig();
  if (!indexable) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/account", "/admin", "/api/", "/go/", "/sign-in/two-factor", "/reset-password"] },
    sitemap: new URL("/sitemap.xml", url).toString(),
  };
}
