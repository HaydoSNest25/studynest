// access: public on purpose. Translates text from public pages for visitors who chose
// another language (D-061). Limited per address, cached, and capped per month.
import { z } from "zod";
import { getDb } from "@/db";
import { signMeta } from "@/modules/agreements/server";
import { TARGETS } from "@/modules/i18n/languages";
import { translateConfig } from "@/modules/i18n/server";
import { MAX_CHARS, MAX_TEXTS, translateTexts } from "@/modules/i18n/translate";
import { allow } from "@/modules/security/limits";

const body = z.object({
  lang: z.enum(TARGETS as [string, ...string[]]),
  texts: z.array(z.string().max(1000)).max(MAX_TEXTS),
});

export async function POST(req: Request) {
  const config = translateConfig();
  if (!config.translator) return Response.json({ error: "Translation is switched off." }, { status: 404 });
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success || parsed.data.texts.reduce((n, t) => n + t.length, 0) > MAX_CHARS) return Response.json({ error: "Bad request" }, { status: 400 });
  const db = getDb();
  const { ip } = await signMeta();
  if (!(await allow(db, "translate", ip ?? "unknown"))) return Response.json({ translations: {}, limited: true }, { status: 429 });
  const result = await translateTexts(db, parsed.data.lang as (typeof TARGETS)[number], parsed.data.texts, config);
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}
