import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { resetAndMigrate } from "../../../tests/db-setup";
import { googleTranslator, translateTexts, usageThisMonth, type Translator } from "./translate";

let db: Database;
let close: () => Promise<void>;
const now = new Date("2027-02-10T01:00:00Z");

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
});
afterAll(async () => close());

describe("page translation", () => {
  it("translates once, then serves from the cache, and skips text without letters", async () => {
    const calls: string[][] = [];
    const translator: Translator = async (texts, lang) => {
      calls.push(texts);
      return texts.map((t) => `[${lang}] ${t}`);
    };
    const first = await translateTexts(db, "vi", ["Find a room", "  Find a room  ", "$250", "Become a host"], { translator, monthlyCap: 1000, now });
    expect(first).toEqual({ translations: { "Find a room": "[vi] Find a room", "Become a host": "[vi] Become a host" }, limited: false });
    expect(calls).toEqual([["Find a room", "Become a host"]]);
    const again = await translateTexts(db, "vi", ["Find a room"], { translator, monthlyCap: 1000, now });
    expect(again.translations["Find a room"]).toBe("[vi] Find a room");
    expect(calls).toHaveLength(1);
    expect(await usageThisMonth(db, now)).toBe("Find a room".length + "Become a host".length);
    // Another language is a separate translation.
    await translateTexts(db, "hi", ["Find a room"], { translator, monthlyCap: 1000, now });
    expect(calls).toHaveLength(2);
  });

  it("stops at the monthly cap but still serves cached text", async () => {
    const translator: Translator = async (texts) => texts.map((t) => `x ${t}`);
    const used = await usageThisMonth(db, now);
    const over = await translateTexts(db, "vi", ["Find a room", "This sentence would go over the monthly budget"], { translator, monthlyCap: used + 10, now });
    expect(over).toEqual({ translations: { "Find a room": "[vi] Find a room" }, limited: true });
    expect(await usageThisMonth(db, now)).toBe(used);
    // A new month has a fresh budget.
    const next = await translateTexts(db, "vi", ["This sentence would go over the monthly budget"], { translator, monthlyCap: 1000, now: new Date("2027-03-02T01:00:00Z") });
    expect(next.limited).toBe(false);
  });

  it("keeps English when the provider fails or is switched off", async () => {
    const broken: Translator = async () => {
      throw new Error("down");
    };
    expect(await translateTexts(db, "ko", ["Contact us"], { translator: broken, monthlyCap: 1000, now })).toEqual({ translations: {}, limited: false });
    expect(await translateTexts(db, "ko", ["Contact us"], { translator: null, monthlyCap: 1000, now })).toEqual({ translations: {}, limited: false });
  });

  it("calls Google with the key in a header and plain-text format", async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    const fake = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response(JSON.stringify({ data: { translations: [{ translatedText: "Xin chào" }] } }));
    }) as unknown as typeof fetch;
    expect(await googleTranslator("AIzaTEST", fake)(["Hello"], "vi")).toEqual(["Xin chào"]);
    expect(seen!.url).not.toContain("AIzaTEST");
    expect((seen!.init.headers as Record<string, string>)["X-Goog-Api-Key"]).toBe("AIzaTEST");
    expect(JSON.parse(String(seen!.init.body))).toEqual({ q: ["Hello"], source: "en", target: "vi", format: "text" });
  });
});
