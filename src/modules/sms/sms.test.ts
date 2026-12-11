import { describe, expect, it, vi } from "vitest";
import { maskPhone, normaliseAuMobile, SmsError, twilioSender } from "./sms";

describe("Australian mobile numbers", () => {
  it("accepts the usual ways of writing one", () => {
    for (const n of ["0412 345 678", "+61 412 345 678", "61412345678", "412345678", "(04) 1234-5678"]) expect(normaliseAuMobile(n)).toBe("+61412345678");
  });
  it("refuses landlines and junk", () => {
    for (const n of ["02 6900 1234", "12345", "+1 415 555 0100", "0412 345 67"]) expect(normaliseAuMobile(n)).toBeNull();
  });
  it("masks all but the last three digits", () => {
    expect(maskPhone("+61412345678")).toBe("04•• ••• 678");
  });
});

describe("Twilio sender", () => {
  const config = { accountSid: `AC${"a".repeat(32)}`, authToken: "t".repeat(32), from: "StudyNest" };
  it("posts the message with basic auth", async () => {
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 201 }));
    await twilioSender(config, fetchImpl as unknown as typeof fetch)("+61412345678", "Your code is 123456");
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain(`/Accounts/${config.accountSid}/Messages.json`);
    expect(String(init.body)).toBe("To=%2B61412345678&From=StudyNest&Body=Your+code+is+123456");
    expect((init.headers as Record<string, string>).Authorization).toMatch(/^Basic /);
  });
  it("reports Twilio's error code without the number", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ code: 21211 }), { status: 400 }));
    const err = await twilioSender(config, fetchImpl as unknown as typeof fetch)("+61412345678", "x").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SmsError);
    expect(String(err)).toContain("21211");
    expect(String(err)).not.toContain("412345678");
  });
});
