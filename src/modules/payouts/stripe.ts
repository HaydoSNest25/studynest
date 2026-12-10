// A small Stripe Connect client over plain HTTPS (no SDK), covering only what host
// payout setup needs: create a host's own Stripe account, send them to Stripe's
// hosted onboarding, and read back whether the account can take payments.
//
// Accounts use controller properties equivalent to a Standard account (D-010):
// full Stripe Dashboard, the host pays Stripe's fees, Stripe covers negative
// balances and collects identity and bank details. StudyNest never sees those.

export class StripeError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}

export type StripeAccount = {
  id: string;
  livemode: boolean;
  detailsSubmitted: boolean;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  requirementsDue: number;
};

export type StripeConnect = {
  createAccount(input: { email: string; userId: string }): Promise<StripeAccount>;
  retrieveAccount(accountId: string): Promise<StripeAccount>;
  createOnboardingLink(input: { accountId: string; refreshUrl: string; returnUrl: string }): Promise<string>;
};

type RawAccount = {
  id: string;
  livemode: boolean;
  details_submitted?: boolean;
  charges_enabled?: boolean;
  payouts_enabled?: boolean;
  requirements?: { currently_due?: string[] | null; past_due?: string[] | null } | null;
};

const ACCOUNT_ID = /^acct_[A-Za-z0-9]+$/;

function toAccount(raw: RawAccount): StripeAccount {
  if (!ACCOUNT_ID.test(raw.id)) throw new StripeError("Stripe returned an unexpected account id", 502);
  const due = new Set([...(raw.requirements?.currently_due ?? []), ...(raw.requirements?.past_due ?? [])]);
  return {
    id: raw.id,
    livemode: raw.livemode === true,
    detailsSubmitted: raw.details_submitted === true,
    chargesEnabled: raw.charges_enabled === true,
    payoutsEnabled: raw.payouts_enabled === true,
    requirementsDue: due.size,
  };
}

export type StripeCall = <T>(
  method: "GET" | "POST",
  path: string,
  params?: Record<string, string>,
  idempotencyKey?: string,
) => Promise<T>;

/** A minimal Stripe API caller. TEST keys only until legal advice is in (D-010). */
export function stripeCaller(secretKey: string, fetchImpl: typeof fetch = fetch): StripeCall {
  // Belt and braces with env.ts: this code must never touch live money until the
  // licence question is answered.
  if (!/^(sk|rk)_test_/.test(secretKey)) throw new Error("Only Stripe test keys are allowed");
  return async function call<T>(method: "GET" | "POST", path: string, params?: Record<string, string>, idempotencyKey?: string): Promise<T> {
    const response = await fetchImpl(`https://api.stripe.com${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${secretKey}`,
        ...(params ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      },
      body: params ? new URLSearchParams(params).toString() : undefined,
      cache: "no-store",
    });
    const body = (await response.json().catch(() => null)) as (T & { error?: { code?: string; type?: string } }) | null;
    if (!response.ok || !body) {
      // Status and error code only: Stripe's messages can echo personal details.
      const code = body?.error?.code ?? body?.error?.type;
      throw new StripeError(`Stripe request failed (HTTP ${response.status}${code ? `, ${code}` : ""})`, response.status, code);
    }
    return body;
  };
}

export function stripeConnect(secretKey: string, fetchImpl: typeof fetch = fetch): StripeConnect {
  const call = stripeCaller(secretKey, fetchImpl);
  return {
    async createAccount({ email, userId }) {
      const raw = await call<RawAccount>(
        "POST",
        "/v1/accounts",
        {
          country: "AU",
          email,
          "controller[stripe_dashboard][type]": "full",
          "controller[fees][payer]": "account",
          "controller[losses][payments]": "stripe",
          "controller[requirement_collection]": "stripe",
          "metadata[studynest_user_id]": userId,
        },
        // Two quick clicks must not make two Stripe accounts for one host.
        `studynest-host-account-${userId}`,
      );
      return toAccount(raw);
    },

    async retrieveAccount(accountId) {
      if (!ACCOUNT_ID.test(accountId)) throw new StripeError("Invalid account id", 400);
      return toAccount(await call<RawAccount>("GET", `/v1/accounts/${accountId}`));
    },

    async createOnboardingLink({ accountId, refreshUrl, returnUrl }) {
      if (!ACCOUNT_ID.test(accountId)) throw new StripeError("Invalid account id", 400);
      const link = await call<{ url?: string }>("POST", "/v1/account_links", {
        account: accountId,
        refresh_url: refreshUrl,
        return_url: returnUrl,
        type: "account_onboarding",
        // Ask for everything up front so hosts aren't stopped again later.
        "collection_options[fields]": "eventually_due",
      });
      if (!link.url || !link.url.startsWith("https://connect.stripe.com/")) {
        throw new StripeError("Stripe returned an unexpected onboarding link", 502);
      }
      return link.url;
    },
  };
}
