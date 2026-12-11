import { describe, expect, it } from "vitest";
import { isControlFlow, normaliseRoute, scrub } from "./errors";

describe("error log hygiene (D-038)", () => {
  it("removes personal details and secrets", () => {
    const out = scrub("Failed for sam.lee@example.com with key sk_test_abcdefghijklmnop, phone 0412 345 678, token=abc123 and id 7f3e9a1b2c4d5e6f7a8b9c0d1e2f3a4b5c");
    expect(out).not.toMatch(/sam\.lee|sk_test_abc|0412|abc123|7f3e9a1b/);
    expect(out).toContain("[email]");
    expect(out).toContain("[key]");
  });
  it("keeps ordinary column names like resolved_at", () => {
    expect(scrub('select "acknowledged_at", "resolved_at" from x')).toContain('"resolved_at"');
  });
  it("groups pages, not ids", () => {
    expect(normaliseRoute("/bookings/123?paid=1")).toBe("/bookings/[id]");
    expect(normaliseRoute("/pay/AbCdEfGhIjKlMnOpQrStUvWxYz012345")).toBe("/pay/[token]");
  });
  it("ignores redirects and not-found", () => {
    expect(isControlFlow({ digest: "NEXT_REDIRECT;replace;/sign-in;307;" })).toBe(true);
    expect(isControlFlow({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" })).toBe(true);
    expect(isControlFlow(new Error("boom"))).toBe(false);
  });
});
