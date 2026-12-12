// access: public on purpose. Counts a page view for StudyNest's own analytics (D-066):
// no cookies, no account, no IP kept. Honours Do Not Track and Global Privacy Control.
import { z } from "zod";
import { getDb } from "@/db";
import { parseEnv } from "@/lib/env";
import { siteConfig } from "@/lib/site";
import { signMeta } from "@/modules/agreements/server";
import { recordView } from "@/modules/analytics/analytics";

const body = z.object({
  path: z.string().max(400),
  referrer: z.string().max(500).nullish(),
  source: z.string().max(100).nullish(),
  lang: z.string().max(10).nullish(),
});

export async function POST(req: Request) {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 204 });
  const secret = parseEnv(process.env).BETTER_AUTH_SECRET;
  if (!secret) return new Response(null, { status: 204 });
  const { ip, userAgent } = await signMeta();
  const optOut = req.headers.get("sec-gpc") === "1" || req.headers.get("dnt") === "1";
  try {
    await recordView(getDb(), parsed.data, { ip, userAgent, ownHost: siteConfig().url.hostname, secret, optOut });
  } catch (err) {
    console.error("Page view not recorded", err instanceof Error ? err.message : err);
  }
  return new Response(null, { status: 204 });
}
