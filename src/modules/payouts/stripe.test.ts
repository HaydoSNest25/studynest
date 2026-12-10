import { describe, expect, it, vi } from "vitest";
import { STRIPE_V2_VERSION, StripeError, redactStripeMessage, stripeConnect } from "./stripe";

function fakeFetch(status: number, body: unknown) {
  return vi.fn<(url: string | URL | Request, init?: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify(body), { status }));
}

const rawAccount = {
  id: "acct_123ABC",
  object: "v2.core.account",
  livemode: false,
  configuration: {
    merchant: { capabilities: { card_payments: { status: "active" }, stripe_balance: { payouts: { status: "restricted" } } } },
  },
  requirements: {
    entries: [
      { description: "external_account", awaiting_action_from: "user", minimum_deadline: { status: "currently_due" } },
      { description: "external_account", awaiting_action_from: "user", minimum_deadline: { status: "past_due" } },
      { description: "tos_acceptance", awaiting_action_from: "user", minimum_deadline: { status: "past_due" } },
      { description: "id_review", awaiting_action_from: "stripe", minimum_deadline: { status: "currently_due" } },
      { description: "later", awaiting_action_from: "user", minimum_deadline: { status: "eventually_due" } },
    ],
  },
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
      detailsSubmitted: false,
      chargesEnabled: true,
      payoutsEnabled: false,
      requirementsDue: 2,
    });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://api.stripe.com/v2/core/accounts");
    expect(init?.method).toBe("POST");
    const headers = init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer sk_test_x");
    expect(headers["Stripe-Version"]).toBe(STRIPE_V2_VERSION);
    expect(headers["Content-Type"]).toBe("application/json");
    expect(headers["Idempotency-Key"]).toMatch(/^studynest-host-account-v2-user_1-\d+$/);
    expect(JSON.parse(String(init?.body))).toEqual({
      contact_email: "jo@example.com",
      identity: { country: "au" },
      dashboard: "full",
      defaults: { responsibilities: { fees_collector: "stripe", losses_collector: "stripe" } },
      configuration: { merchant: { capabilities: { card_payments: { requested: true } } } },
      metadata: { studynest_user_id: "user_1" },
      include: ["configuration.merchant", "requirements"],
    });
  });

  it("counts the host's part as done once nothing current waits on them", async () => {
    const done = { ...rawAccount, requirements: { entries: [rawAccount.requirements.entries[3]!, rawAccount.requirements.entries[4]!] } };
    const fetch = fakeFetch(200, done);
    const account = await stripeConnect("sk_test_x", fetch).retrieveAccount("acct_123ABC");
    expect(account.detailsSubmitted).toBe(true);
    expect(account.requirementsDue).toBe(0);
    expect(fetch.mock.calls[0][0]).toBe(
      "https://api.stripe.com/v2/core/accounts/acct_123ABC?include%5B0%5D=configuration.merchant&include%5B1%5D=requirements",
    );
  });

  it("makes an onboarding link and only accepts Stripe-hosted URLs", async () => {
    const good = fakeFetch(200, { url: "https://accounts.stripe.com/r/acct_1#alu_test_abc" });
    const client = stripeConnect("sk_test_x", good);
    await expect(
      client.createOnboardingLink({ accountId: "acct_1", refreshUrl: "https://a/r", returnUrl: "https://a/b" }),
    ).resolves.toBe("https://accounts.stripe.com/r/acct_1#alu_test_abc");
    expect(good.mock.calls[0][0]).toBe("https://api.stripe.com/v2/core/account_links");
    expect(JSON.parse(String(good.mock.calls[0][1]?.body))).toEqual({
      account: "acct_1",
      use_case: {
        type: "account_onboarding",
        account_onboarding: { configurations: ["merchant"], refresh_url: "https://a/r", return_url: "https://a/b" },
      },
    });
    const lookalike = stripeConnect("sk_test_x", fakeFetch(200, { url: "https://accounts.stripe.com.evil.example/x" }));
    await expect(lookalike.createOnboardingLink({ accountId: "acct_1", refreshUrl: "x", returnUrl: "y" })).rejects.toThrow(StripeError);
    const evil = stripeConnect("sk_test_x", fakeFetch(200, { url: "https://evil.example/phish" }));
    await expect(evil.createOnboardingLink({ accountId: "acct_1", refreshUrl: "x", returnUrl: "y" })).rejects.toThrow(StripeError);
  });

  it("falls back to a v1 account link when Stripe refuses the v2 one", async () => {
    const fetch = vi.fn(async (url: string | URL | Request) =>
      String(url).includes("/v2/")
        ? new Response(JSON.stringify({ error: { type: "invalid_request_error", code: "invalid_fields" } }), { status: 400 })
        : new Response(JSON.stringify({ url: "https://connect.stripe.com/setup/s/abc" }), { status: 200 }),
    );
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const url = await stripeConnect("sk_test_x", fetch).createOnboardingLink({ accountId: "acct_1", refreshUrl: "https://a/r", returnUrl: "https://a/b" });
    expect(url).toBe("https://connect.stripe.com/setup/s/abc");
    expect(String(fetch.mock.calls[1]![0])).toBe("https://api.stripe.com/v1/account_links");
    expect(spy).toHaveBeenCalledWith("Stripe v2 account link refused, trying v1:", expect.stringContaining("invalid_fields"));
    spy.mockRestore();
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
