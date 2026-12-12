import { describe, expect, it } from "vitest";
import { deviceOf, isBot, normalisePath, referrerHost, sourceTag, visitorCode } from "./analytics";

const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148";

describe("analytics helpers", () => {
  it("blanks ids and tokens so no view points at a person or booking", () => {
    expect(normalisePath("/rooms/42?to=7#travel")).toBe("/rooms/[id]");
    expect(normalisePath("/pay/abc")).toBe("/pay/[token]");
    expect(normalisePath("/bookings/123/receipts/9")).toBe("/bookings/[id]/receipts/[id]");
    expect(normalisePath("/account/AC-1234567")).toBe("/account/[id]");
    expect(normalisePath("/admin/hosts")).toBeNull();
    expect(normalisePath("//evil.example")).toBeNull();
    expect(normalisePath("rooms")).toBeNull();
  });

  it("ignores bots and sorts devices", () => {
    expect(isBot("Googlebot/2.1")).toBe(true);
    expect(isBot(null)).toBe(true);
    expect(isBot(CHROME)).toBe(false);
    expect(deviceOf(CHROME)).toBe("desktop");
    expect(deviceOf(IPHONE)).toBe("mobile");
  });

  it("keeps only the referring site's name, never our own", () => {
    expect(referrerHost("https://www.facebook.com/some/post?x=1", "studynest.au")).toBe("facebook.com");
    expect(referrerHost("https://studynest.au/rooms", "studynest.au")).toBeNull();
    expect(referrerHost("not a url", "studynest.au")).toBeNull();
    expect(sourceTag("CSU Flyer!")).toBe("csuflyer");
  });

  it("gives one browser the same code on one day, and a different one the next", () => {
    const a = visitorCode("secret", "2026-12-12", "1.2.3.4", CHROME);
    expect(a).toHaveLength(16);
    expect(visitorCode("secret", "2026-12-12", "1.2.3.4", CHROME)).toBe(a);
    expect(visitorCode("secret", "2026-12-13", "1.2.3.4", CHROME)).not.toBe(a);
    expect(a).not.toContain("1.2.3.4");
  });
});
