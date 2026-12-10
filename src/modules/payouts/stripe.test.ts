import { describe, expect, it, vi } from "vitest";
import { StripeError, redactStripeMessage, stripeConnect } from "./stripe";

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
    expect(headers["Idempotency-Key"]).toMatch(/^studynest-host-account-user_1-\d+$/);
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

  it("logs the field name and Stripe request id, never values", async () => {
    const fetch = vi.fn(async () =>
      new Response(JSON.stringify({ error: { type: "invalid_request_error", param: "controller[fees][payer]", message: "jo@example.com" } }), {
        status: 400,
        headers: { "request-id": "req_abc123" },
      }),
    );
    const error = (await stripeConnect("sk_test_x", fetch).retrieveAccount("acct_1").catch((e: unknown) => e)) as StripeError;
    expect(error.logDetail).toBe('Stripe request failed (HTTP 400, invalid_request_error) param=controller[fees][payer] request=req_abc123 reason="[email]"');
    const odd = fakeFetch(400, { error: { param: "jo@example.com" } });
    const oddError = (await stripeConnect("sk_test_x", odd).retrieveAccount("acct_1").catch((e: unknown) => e)) as StripeError;
    expect(oddError.logDetail).not.toContain("example.com");
  });

  it("masks personal details in Stripe's reason", () => {
    expect(redactStripeMessage("You can only create new accounts if you've signed up for Connect")).toBe("You can only create new accounts if you've signed up for Connect");
    const masked = redactStripeMessage('Account acct_1Ul1VnPqbBicu6o6 for jo@example.com, phone 0412 345 678 "x"')!;
    expect(masked).toBe("Account [id] for [email] phone [number] 'x'");
    expect(redactStripeMessage(undefined)).toBeUndefined();
  });
});

describe("Stripe payouts and balance (host's own account)", () => {
  it("reads payouts from the host's account, newest first, as Sydney dates", async () => {
    const fetch = fakeFetch(200, {
      data: [
        { id: "po_1", amount: 51234, currency: "aud", arrival_date: 1796860800, status: "paid", automatic: true },
        { id: "po_2", amount: 100, currency: "aud", arrival_date: 1796947200, status: "weird", automatic: false },
      ],
    });
    const payouts = await stripeConnect("sk_test_x", fetch).listPayouts("acct_123ABC", 500);
    expect(payouts[0]).toEqual({ id: "po_1", amountCents: 51234, currency: "AUD", arrivalDate: "2026-12-10", status: "paid", automatic: true });
    expect(payouts[1]!.status).toBe("pending");
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://api.stripe.com/v1/payouts?limit=100");
    expect(init?.method).toBe("GET");
    expect(init?.body).toBeUndefined();
    expect((init?.headers as Record<string, string>)["Stripe-Account"]).toBe("acct_123ABC");
  });

  it("adds up only the Australian dollar balance", async () => {
    const fetch = fakeFetch(200, {
      available: [{ amount: 1000, currency: "aud" }, { amount: 999, currency: "usd" }],
      pending: [{ amount: 250, currency: "aud" }],
    });
    expect(await stripeConnect("sk_test_x", fetch).retrieveBalance("acct_123ABC")).toEqual({ availableCents: 1000, pendingCents: 250 });
  });

  it("refuses bad account ids and odd payout ids", async () => {
    await expect(stripeConnect("sk_test_x", fakeFetch(200, {})).listPayouts("acct_../x")).rejects.toThrow(StripeError);
    const odd = fakeFetch(200, { data: [{ id: "<script>", amount: 1, currency: "aud", arrival_date: 0, status: "paid" }] });
    await expect(stripeConnect("sk_test_x", odd).listPayouts("acct_123ABC")).rejects.toThrow(StripeError);
  });
});

describe("stripeFailureMessage", () => {
  it("doesn't blame an outage for a refused key", async () => {
    const { stripeFailureMessage } = await import("./stripe");
    expect(stripeFailureMessage(new StripeError("x", 403, "more_permissions_required"))).toMatch(/our side/);
    expect(stripeFailureMessage(new StripeError("x", 503))).toMatch(/couldn't be reached/);
  });
});
