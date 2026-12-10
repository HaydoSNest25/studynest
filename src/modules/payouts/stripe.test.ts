import { describe, expect, it, vi } from "vitest";
import { StripeError, stripeConnect } from "./stripe";

function fakeFetch(status: number, body: unknown) {
  return vi.fn<(url: string | URL | Request, init?: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify(body), { status }));
}

const rawAccount = {
  id: "acct_123ABC",
  livemode: false,
  details_submitted: true,
  charges_enabled: true,
  payouts_enabled: false,
  requirements: { currently_due: ["external_account", "tos_acceptance.date"], past_due: ["external_account"] },
};

describe("Stripe Connect client", () => {
  it("refuses live keys outright", () => {
    expect(() => stripeConnect("sk_live_abc")).toThrow(/test keys/);
    expect(() => stripeConnect("rk_live_abc")).toThrow(/test keys/);
  });

  it("creates a Standard-style account the host controls and pays fees on", async () => {
    const fetch = fakeFetch(200, rawAccount);
    const account = await stripeConnect("sk_test_x", fetch).createAccount({ email: "jo@example.com", userId: "user_1" });
    expect(account).toEqual({
      id: "acct_123ABC",
      livemode: false,
      detailsSubmitted: true,
      chargesEnabled: true,
      payoutsEnabled: false,
      requirementsDue: 2,
    });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://api.stripe.com/v1/accounts");
    expect(init?.method).toBe("POST");
    const headers = init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer sk_test_x");
    expect(headers["Idempotency-Key"]).toBe("studynest-host-account-user_1");
    const params = new URLSearchParams(String(init?.body));
    expect(Object.fromEntries(params)).toEqual({
      country: "AU",
      email: "jo@example.com",
      "controller[stripe_dashboard][type]": "full",
      "controller[fees][payer]": "account",
      "controller[losses][payments]": "stripe",
      "controller[requirement_collection]": "stripe",
      "metadata[studynest_user_id]": "user_1",
    });
  });

  it("makes an onboarding link and only accepts Stripe-hosted URLs", async () => {
    const good = fakeFetch(200, { url: "https://connect.stripe.com/setup/s/abc" });
    const client = stripeConnect("sk_test_x", good);
    await expect(
      client.createOnboardingLink({ accountId: "acct_1", refreshUrl: "https://a/r", returnUrl: "https://a/b" }),
    ).resolves.toBe("https://connect.stripe.com/setup/s/abc");
    expect(Object.fromEntries(new URLSearchParams(String(good.mock.calls[0][1]?.body)))).toMatchObject({
      account: "acct_1",
      type: "account_onboarding",
      refresh_url: "https://a/r",
      return_url: "https://a/b",
    });
    const evil = stripeConnect("sk_test_x", fakeFetch(200, { url: "https://evil.example/phish" }));
    await expect(evil.createOnboardingLink({ accountId: "acct_1", refreshUrl: "x", returnUrl: "y" })).rejects.toThrow(StripeError);
  });

  it("refuses malformed account ids before calling Stripe", async () => {
    const fetch = fakeFetch(200, rawAccount);
    await expect(stripeConnect("sk_test_x", fetch).retrieveAccount("acct_1/../../charges")).rejects.toThrow(/Invalid account/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reports failures by status and code without Stripe's message text", async () => {
    const fetch = fakeFetch(400, { error: { code: "parameter_invalid", message: "jo@example.com is bad" } });
    const error = await stripeConnect("sk_test_x", fetch).retrieveAccount("acct_1").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(StripeError);
    expect((error as Error).message).toBe("Stripe request failed (HTTP 400, parameter_invalid)");
    expect((error as Error).message).not.toContain("example.com");
  });
});
