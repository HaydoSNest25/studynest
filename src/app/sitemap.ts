import type { MetadataRoute } from "next";
import { PUBLIC_PAGES, siteConfig } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const { url } = siteConfig();
  return PUBLIC_PAGES.map((path) => ({ url: new URL(path, url).toString() }));
}
