import { describe, expect, it } from "vitest";
import { verifyCaptcha } from "./captcha";

const reply = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("verifyCaptcha (D-031)", () => {
  it("accepts an answer Cloudflare confirms for our site", async () => {
    expect(await verifyCaptcha("tok", "1.2.3.4", { secret: "s", hostname: "studynest.au", fetchImpl: reply({ success: true, hostname: "studynest.au" }) })).toBe(true);
  });
  it("refuses failures, other sites, empty answers and outages", async () => {
    expect(await verifyCaptcha("tok", null, { secret: "s", fetchImpl: reply({ success: false }) })).toBe(false);
    expect(await verifyCaptcha("tok", null, { secret: "s", hostname: "studynest.au", fetchImpl: reply({ success: true, hostname: "evil.example" }) })).toBe(false);
    expect(await verifyCaptcha("", null, { secret: "s", fetchImpl: reply({ success: true }) })).toBe(false);
    expect(await verifyCaptcha("tok", null, { secret: "s", fetchImpl: reply({}, 500) })).toBe(false);
    const down = (async () => { throw new Error("offline"); }) as unknown as typeof fetch;
    expect(await verifyCaptcha("tok", null, { secret: "s", fetchImpl: down })).toBe(false);
  });
});
