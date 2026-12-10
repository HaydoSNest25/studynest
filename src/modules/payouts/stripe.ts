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
    /** Which request field Stripe objected to (a field name, never a value). */
    readonly param?: string,
    /** Stripe's request id (req_...), to look the call up in Stripe's own logs. */
    readonly requestId?: string,
    /** Stripe's explanation with emails, ids and numbers masked (see redactStripeMessage). */
    readonly reason?: string,
  ) {
    super(message);
  }

  /** A log line with no personal details: status, code, field name and request id. */
  get logDetail(): string {
    return [this.message, this.param && `param=${this.param}`, this.requestId && `request=${this.requestId}`, this.reason && `reason="${this.reason}"`].filter(Boolean).join(" ");
  }
}

/**
 * Stripe's error text, safe for logs: emails, Stripe object ids and any run of
 * digits are masked, and it is cut to 300 characters. It explains setup problems
 * ("signed up for Connect" and the like) without carrying a person's details.
 */
export function redactStripeMessage(message: unknown): string | undefined {
  if (typeof message !== "string" || !message.trim()) return undefined;
  return message
    .replace(/[^\s@]+@[^\s@]+/g, "[email]")
    .replace(/\b[a-z]{2,6}_[A-Za-z0-9]{6,}\b/g, "[id]")
    .replace(/\d[\d\s-]{2,}\d/g, "[number]")
    .replace(/["\n\r]/g, "'")
    .slice(0, 300);
}

/**
 * What to tell a person when a Stripe call fails. A refused key (401/403) is a
 * setup problem on our side, not an outage, so don't send them away to retry.
 */
export function stripeFailureMessage(error: StripeError): string {
  if (error.status === 401 || error.status === 403) {
    return "This isn't working on our side right now. We're fixing it; please try again later or send us a message.";
  }
  return "Stripe couldn't be reached. Please try again in a few minutes.";
}

export type StripeAccount = {
  id: string;
  livemode: boolean;
  detailsSubmitted: boolean;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  requirementsDue: number;
};

export type StripePayout = {
  id: string;
  amountCents: number;
  currency: string;
  arrivalDate: string; // YYYY-MM-DD
  status: "paid" | "pending" | "in_transit" | "canceled" | "failed";
  automatic: boolean;
};

export type StripeBalance = {
  // AUD only: hosts' accounts are Australian. Other currencies are ignored.
  availableCents: number;
  pendingCents: number;
};

export type StripeConnect = {
  createAccount(input: { email: string; userId: string }): Promise<StripeAccount>;
  retrieveAccount(accountId: string): Promise<StripeAccount>;
  createOnboardingLink(input: { accountId: string; refreshUrl: string; returnUrl: string }): Promise<string>;
  /** Most recent payouts from the host's Stripe balance to their bank, newest first. */
  listPayouts(accountId: string, limit?: number): Promise<StripePayout[]>;
  retrieveBalance(accountId: string): Promise<StripeBalance>;
};

type RawPayout = { id: string; amount: number; currency: string; arrival_date: number; status: string; automatic?: boolean };
type RawBalance = { available?: { amount: number; currency: string }[]; pending?: { amount: number; currency: string }[] };

const PAYOUT_STATUSES = new Set(["paid", "pending", "in_transit", "canceled", "failed"]);

function toPayout(raw: RawPayout): StripePayout {
  if (!/^po_[A-Za-z0-9]+$/.test(raw.id) || !Number.isSafeInteger(raw.amount)) throw new StripeError("Stripe returned an unexpected payout", 502);
  return {
    id: raw.id,
    amountCents: raw.amount,
    currency: raw.currency.toUpperCase(),
    arrivalDate: new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(new Date(raw.arrival_date * 1000)),
    status: (PAYOUT_STATUSES.has(raw.status) ? raw.status : "pending") as StripePayout["status"],
    automatic: raw.automatic !== false,
  };
}

const sumAud = (list: { amount: number; currency: string }[] | undefined) =>
  (list ?? []).filter((b) => b.currency === "aud").reduce((n, b) => n + b.amount, 0);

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
  onBehalfOf?: string,
) => Promise<T>;

/** A minimal Stripe API caller. TEST keys only until legal advice is in (D-010). */
export function stripeCaller(secretKey: string, fetchImpl: typeof fetch = fetch): StripeCall {
  // Belt and braces with env.ts: this code must never touch live money until the
  // licence question is answered.
  if (!/^(sk|rk)_test_/.test(secretKey)) throw new Error("Only Stripe test keys are allowed");
  return async function call<T>(method: "GET" | "POST", path: string, params?: Record<string, string>, idempotencyKey?: string, onBehalfOf?: string): Promise<T> {
    // GET parameters go in the query string; POST parameters in the body.
    const query = method === "GET" && params ? `?${new URLSearchParams(params)}` : "";
    const body = method === "POST" && params ? new URLSearchParams(params).toString() : undefined;
    const response = await fetchImpl(`https://api.stripe.com${path}${query}`, {
      method,
      headers: {
        Authorization: `Bearer ${secretKey}`,
        ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
        // Read from the host's own connected account (their balance and payouts).
        ...(onBehalfOf ? { "Stripe-Account": onBehalfOf } : {}),
      },
      body,
      cache: "no-store",
    });
    const json = (await response.json().catch(() => null)) as (T & { error?: { code?: string; type?: string; param?: string; message?: string } }) | null;
    if (!response.ok || !json) {
      // Status and error code only: Stripe's messages can echo personal details.
      const code = json?.error?.code ?? json?.error?.type;
      const param = typeof json?.error?.param === "string" && /^[\w\[\]]{1,80}$/.test(json.error.param) ? json.error.param : undefined;
      const requestId = response.headers?.get?.("request-id") ?? undefined;
      throw new StripeError(`Stripe request failed (HTTP ${response.status}${code ? `, ${code}` : ""})`, response.status, code, param, requestId, redactStripeMessage(json?.error?.message));
    }
    return json;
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
        // Two quick clicks must not make two Stripe accounts for one host. The key
        // changes every 10 minutes: Stripe replays a saved error for 24 hours, so a
        // fixed key would keep failing after a Stripe setup problem is fixed.
        `studynest-host-account-${userId}-${Math.floor(Date.now() / 600_000)}`,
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

    async listPayouts(accountId, limit = 24) {
      if (!ACCOUNT_ID.test(accountId)) throw new StripeError("Invalid account id", 400);
      const list = await call<{ data?: RawPayout[] }>("GET", "/v1/payouts", { limit: String(Math.min(Math.max(limit, 1), 100)) }, undefined, accountId);
      return (list.data ?? []).map(toPayout);
    },

    async retrieveBalance(accountId) {
      if (!ACCOUNT_ID.test(accountId)) throw new StripeError("Invalid account id", 400);
      const raw = await call<RawBalance>("GET", "/v1/balance", undefined, undefined, accountId);
      return { availableCents: sumAud(raw.available), pendingCents: sumAud(raw.pending) };
    },
  };
}
