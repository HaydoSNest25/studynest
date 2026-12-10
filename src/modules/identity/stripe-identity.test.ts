import { describe, expect, it, vi } from "vitest";
import { isAdult, namesMatch, stripeIdentity } from "./stripe-identity";

const reply = (body: unknown, status = 200) =>
  vi.fn<(url: string | URL | Request, init?: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify(body), { status }));

describe("Stripe Identity client", () => {
  it("asks for an ID document plus a live selfie and returns Stripe's page", async () => {
    const fetch = reply({ id: "vs_123", livemode: false, status: "requires_input", url: "https://verify.stripe.com/start/abc" });
    const session = await stripeIdentity("sk_test_x", fetch).createSession({ userId: "u1", returnUrl: "https://site/host/identity/return" });
    expect(session).toEqual({ id: "vs_123", livemode: false, status: "requires_input", url: "https://verify.stripe.com/start/abc", lastErrorCode: null });
    const params = Object.fromEntries(new URLSearchParams(String(fetch.mock.calls[0][1]?.body)));
    expect(params).toMatchObject({
      type: "document",
      "options[document][require_matching_selfie]": "true",
      "options[document][require_live_capture]": "true",
      client_reference_id: "u1",
      return_url: "https://site/host/identity/return",
    });
  });

  it("ignores links that aren't Stripe's verification pages", async () => {
    const fetch = reply({ id: "vs_123", livemode: false, status: "requires_input", url: "https://evil.example/x" });
    expect((await stripeIdentity("sk_test_x", fetch).retrieveSession("vs_123")).url).toBeNull();
  });

  it("refuses live keys and odd ids", async () => {
    expect(() => stripeIdentity("sk_live_x")).toThrow(/test keys/);
    const fetch = reply({});
    await expect(stripeIdentity("sk_test_x", fetch).retrieveSession("vs_1/../x")).rejects.toThrow(/Invalid session/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reads the verified name and date of birth only from a verified session", async () => {
    const fetch = reply({
      id: "vs_1",
      livemode: false,
      status: "verified",
      verified_outputs: { first_name: "Jo", last_name: "Host", dob: { day: 2, month: 3, year: 1970 } },
    });
    const person = await stripeIdentity("sk_test_x", fetch).verifiedPerson("vs_1");
    expect(person).toEqual({ firstName: "Jo", lastName: "Host", dob: { day: 2, month: 3, year: 1970 } });
    expect(String(fetch.mock.calls[0][0])).toContain("expand[]=verified_outputs");
  });
});

describe("ID rules", () => {
  it("matches names ignoring case, accents, hyphens and middle names", () => {
    expect(namesMatch({ firstName: "MARY JANE", lastName: "O'Brien-Smith" }, { givenName: "Mary", familyName: "obrien smith" })).toBe(true);
    expect(namesMatch({ firstName: "José", lastName: "Núñez" }, { givenName: "jose", familyName: "Nunez" })).toBe(true);
    expect(namesMatch({ firstName: "Mary", lastName: "Smith" }, { givenName: "Maria", familyName: "Smith" })).toBe(false);
    expect(namesMatch({ firstName: "Mary", lastName: "Smith" }, { givenName: "Mary", familyName: "Smithers" })).toBe(false);
    expect(namesMatch({ firstName: "Mary", lastName: "" }, { givenName: "Mary", familyName: "" })).toBe(false);
    expect(namesMatch({ firstName: "Mary", lastName: "Smith" }, { givenName: null, familyName: "Smith" })).toBe(false);
  });

  it("checks the host is 18 or over on the day", () => {
    const today = new Date("2026-12-10T00:00:00Z");
    expect(isAdult({ day: 10, month: 12, year: 2008 }, today)).toBe(true);
    expect(isAdult({ day: 11, month: 12, year: 2008 }, today)).toBe(false);
    expect(isAdult(null, today)).toBe(false);
  });
});
