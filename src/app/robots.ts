import type { MetadataRoute } from "next";
import { marketingUrl } from "@/lib/public-site";
import { siteConfig } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  const { url, indexable } = siteConfig();
  if (!indexable) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/account", "/admin", "/api/", "/go/", "/sign-in/two-factor", "/reset-password", "/host/", "/host$", "/student/", "/student$", "/bookings/", "/pay/", "/references/"] },
    sitemap: new URL("/sitemap.xml", marketingUrl(url)).toString(),
  };
}
