import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { getDb } from "@/db";
import { openJobs } from "@/modules/careers/careers";
import { activePartners } from "@/modules/marketing/marketing";
import { PUBLIC_PAGES, siteConfig } from "@/lib/site";

// Public pages plus each open job. Room pages are found through /rooms, which search
// engines can follow; they change too often to list here.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const { url } = siteConfig();
  const pages: MetadataRoute.Sitemap = PUBLIC_PAGES.map((path) => ({ url: new URL(path, url).toString() }));
  try {
    const jobs = await openJobs(getDb());
    for (const j of jobs) pages.push({ url: new URL(`/careers/${j.slug}`, url).toString(), lastModified: j.updatedAt });
  } catch (error) {
    console.error("Sitemap jobs skipped:", error instanceof Error ? error.message : "unknown");
  }
  try {
    if ((await activePartners(getDb())).length > 0) pages.push({ url: new URL("/deals", url).toString() });
  } catch (error) {
    console.error("Sitemap deals skipped:", error instanceof Error ? error.message : "unknown");
  }
  return pages;
}
