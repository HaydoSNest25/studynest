// Page translation with a cache and a monthly budget (D-061).
import { createHash } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { translations, translationUsage } from "@/db/schema";
import { worthTranslating, type Lang } from "./languages";

/** Translates English strings into `lang`, in order. Throws if the provider fails. */
export type Translator = (texts: string[], lang: Exclude<Lang, "en">) => Promise<string[]>;

export const MAX_TEXTS = 100;
export const MAX_CHARS = 8000;

const hashOf = (s: string) => createHash("sha256").update(s).digest("base64url");
const monthOf = (now: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney", year: "numeric", month: "2-digit" }).format(now);

/** Reserves `n` characters of this month's budget. False (and nothing reserved) if it would go over. */
async function reserve(db: Database, n: number, cap: number, now: Date) {
  if (n > cap) return false;
  const rows = await db
    .insert(translationUsage)
    .values({ month: monthOf(now), chars: n })
    .onConflictDoUpdate({ target: translationUsage.month, set: { chars: sql`${translationUsage.chars} + excluded.chars` }, setWhere: sql`${translationUsage.chars} + excluded.chars <= ${cap}` })
    .returning({ chars: translationUsage.chars });
  return rows.length > 0;
}

export async function usageThisMonth(db: Pick<Database, "select">, now = new Date()) {
  const [r] = await db.select({ chars: translationUsage.chars }).from(translationUsage).where(eq(translationUsage.month, monthOf(now)));
  return r?.chars ?? 0;
}

/**
 * Returns a translation for each string it could translate: cached ones always, new ones
 * while under the monthly cap. `limited` is true when the budget stopped some.
 */
export async function translateTexts(
  db: Database,
  lang: Exclude<Lang, "en">,
  input: string[],
  opts: { translator: Translator | null; monthlyCap: number; now?: Date },
): Promise<{ translations: Record<string, string>; limited: boolean }> {
  const now = opts.now ?? new Date();
  const texts = [...new Set(input.map((t) => t.trim()).filter(worthTranslating))].slice(0, MAX_TEXTS);
  const out: Record<string, string> = {};
  if (texts.length === 0) return { translations: out, limited: false };
  const byHash = new Map(texts.map((t) => [hashOf(t), t]));
  const cached = await db
    .select({ hash: translations.hash, text: translations.text })
    .from(translations)
    .where(and(eq(translations.lang, lang), inArray(translations.hash, [...byHash.keys()])));
  for (const c of cached) {
    out[byHash.get(c.hash)!] = c.text;
    byHash.delete(c.hash);
  }
  const missing = [...byHash.values()];
  if (missing.length === 0 || !opts.translator) return { translations: out, limited: false };
  const chars = missing.reduce((n, t) => n + t.length, 0);
  if (chars > MAX_CHARS || !(await reserve(db, chars, opts.monthlyCap, now))) return { translations: out, limited: true };
  let done: string[];
  try {
    done = await opts.translator(missing, lang);
  } catch (error) {
    console.error("Translation failed:", error instanceof Error ? error.message : "unknown");
    return { translations: out, limited: false };
  }
  const rows = missing.flatMap((source, i) => (typeof done[i] === "string" && done[i] ? [{ lang, hash: hashOf(source), source, text: done[i]! }] : []));
  if (rows.length) await db.insert(translations).values(rows).onConflictDoNothing();
  for (const r of rows) out[r.source] = r.text;
  return { translations: out, limited: false };
}

/** Google Cloud Translation Basic (v2). Plain text in, plain text out. */
export function googleTranslator(key: string, fetcher: typeof fetch = fetch): Translator {
  return async (texts, lang) => {
    const res = await fetcher("https://translation.googleapis.com/language/translate/v2", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key },
      body: JSON.stringify({ q: texts, source: "en", target: lang, format: "text" }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`Google Translation HTTP ${res.status}`);
    const json = (await res.json()) as { data?: { translations?: { translatedText?: string }[] } };
    return (json.data?.translations ?? []).map((t) => t.translatedText ?? "");
  };
}
