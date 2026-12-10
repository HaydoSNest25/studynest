// A small Stripe Connect client over plain HTTPS (no SDK), covering only what host
// payout setup needs: create a host's own Stripe account, send them to Stripe's
// hosted onboarding, and read back whether the account can take payments.
//
// Host accounts are Accounts v2 configured like a Standard account (D-010):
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

/** A log line for any failure in Stripe code: full safe detail for Stripe errors. */
export function stripeLogDetail(error: unknown): string {
  if (error instanceof StripeError) return error.logDetail;
  return error instanceof Error ? error.message : "unknown";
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

type Capability = { status?: string } | null | undefined;
type RawAccount = {
  id: string;
  livemode: boolean;
  configuration?: {
    merchant?: { capabilities?: { card_payments?: Capability; stripe_balance?: { payouts?: Capability } | null } | null } | null;
  } | null;
  requirements?: {
    entries?: { awaiting_action_from?: string; minimum_deadline?: { status?: string } | null; description?: string }[] | null;
  } | null;
};

const ACCOUNT_ID = /^acct_[A-Za-z0-9]+$/;

type RawV1Account = {
  id: string;
  livemode: boolean;
  details_submitted?: boolean;
  charges_enabled?: boolean;
  payouts_enabled?: boolean;
  requirements?: { currently_due?: string[] | null; past_due?: string[] | null } | null;
};

/** Status from the v1 Account view: Stripe's own definitive on/off flags. */
function toAccountV1(raw: RawV1Account): StripeAccount {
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

function toAccount(raw: RawAccount): StripeAccount {
  if (!ACCOUNT_ID.test(raw.id)) throw new StripeError("Stripe returned an unexpected account id", 502);
  // Things the host still has to do now (not Stripe's own reviews, not "eventually" items).
  const due = (raw.requirements?.entries ?? []).filter(
    (e) => e.awaiting_action_from === "user" && ["currently_due", "past_due"].includes(e.minimum_deadline?.status ?? ""),
  );
  const caps = raw.configuration?.merchant?.capabilities;
  return {
    id: raw.id,
    livemode: raw.livemode === true,
    // Accounts v2 has no "details submitted" flag: the host has finished their part
    // once nothing currently due is waiting on them.
    detailsSubmitted: due.length === 0,
    chargesEnabled: caps?.card_payments?.status === "active",
    payoutsEnabled: caps?.stripe_balance?.payouts?.status === "active",
    requirementsDue: new Set(due.map((e) => e.description ?? "")).size,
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
    return parseStripeResponse<T>(response);
  };
}

async function parseStripeResponse<T>(response: Response): Promise<T> {
  const json = (await response.json().catch(() => null)) as (T & { error?: { code?: string; type?: string; param?: string; message?: string } }) | null;
  if (!response.ok || !json) {
    // Status, code, field name and request id; Stripe's message only with personal details masked.
    const code = json?.error?.code ?? json?.error?.type;
    const param = typeof json?.error?.param === "string" && /^[\w\[\].]{1,80}$/.test(json.error.param) ? json.error.param : undefined;
    const requestId = response.headers?.get?.("request-id") ?? undefined;
    throw new StripeError(`Stripe request failed (HTTP ${response.status}${code ? `, ${code}` : ""})`, response.status, code, param, requestId, redactStripeMessage(json?.error?.message));
  }
  return json;
}

/**
 * Stripe's v2 API (Accounts v2): JSON bodies and a pinned API version. Stripe
 * refuses v1 account creation for new Connect platforms, so host accounts are
 * created, read and onboarded through v2. Balance and payouts stay on v1.
 */
export const STRIPE_V2_VERSION = "2026-11-18.endive";

function stripeV2Caller(secretKey: string, fetchImpl: typeof fetch) {
  if (!/^(sk|rk)_test_/.test(secretKey)) throw new Error("Only Stripe test keys are allowed");
  return async function callV2<T>(method: "GET" | "POST", path: string, input: { query?: Record<string, string>; json?: unknown; idempotencyKey?: string } = {}): Promise<T> {
    const query = input.query ? `?${new URLSearchParams(input.query)}` : "";
    const response = await fetchImpl(`https://api.stripe.com${path}${query}`, {
      method,
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Stripe-Version": STRIPE_V2_VERSION,
        ...(input.json !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(input.idempotencyKey ? { "Idempotency-Key": input.idempotencyKey } : {}),
      },
      body: input.json !== undefined ? JSON.stringify(input.json) : undefined,
      cache: "no-store",
    });
    return parseStripeResponse<T>(response);
  };
}

export function stripeConnect(secretKey: string, fetchImpl: typeof fetch = fetch): StripeConnect {
  const call = stripeCaller(secretKey, fetchImpl);
  const callV2 = stripeV2Caller(secretKey, fetchImpl);
  return {
    async createAccount({ email, userId }) {
      const raw = await callV2<RawAccount>("POST", "/v2/core/accounts", {
        json: {
          contact_email: email,
          identity: { country: "au" },
          // Equivalent of a Standard account (D-010): the host's own full Stripe
          // Dashboard, Stripe charges its fees to the host, Stripe covers negative
          // balances and collects identity and bank details. StudyNest never sees those.
          dashboard: "full",
          defaults: { responsibilities: { fees_collector: "stripe", losses_collector: "stripe" } },
          configuration: { merchant: { capabilities: { card_payments: { requested: true } } } },
          metadata: { studynest_user_id: userId },
          include: ["configuration.merchant", "requirements"],
        },
        // Two quick clicks must not make two Stripe accounts for one host. The key
        // changes every 10 minutes: Stripe replays a saved error for 24 hours, so a
        // fixed key would keep failing after a Stripe setup problem is fixed.
        idempotencyKey: `studynest-host-account-v2-${userId}-${Math.floor(Date.now() / 600_000)}`,
      });
      return toAccount(raw);
    },

    async retrieveAccount(accountId) {
      if (!ACCOUNT_ID.test(accountId)) throw new StripeError("Invalid account id", 400);
      // Stripe's v1 view of the account gives plain "can take payments" and "can
      // pay out" flags, which Stripe keeps in step for v2 accounts. Fall back to
      // the v2 view only if Stripe refuses the v1 read.
      try {
        return toAccountV1(await call<RawV1Account>("GET", `/v1/accounts/${accountId}`));
      } catch (error) {
        if (!(error instanceof StripeError) || error.status !== 400) throw error;
        console.error("Stripe v1 account read refused, trying v2:", error.logDetail);
        return toAccount(
          await callV2<RawAccount>("GET", `/v2/core/accounts/${accountId}`, {
            query: { "include[0]": "configuration.merchant", "include[1]": "requirements" },
          }),
        );
      }
    },

    async createOnboardingLink({ accountId, refreshUrl, returnUrl }) {
      if (!ACCOUNT_ID.test(accountId)) throw new StripeError("Invalid account id", 400);
      // A v1 Account Link: Stripe accepts these for v2 accounts with the full
      // Dashboard (the v2 link endpoint refused our account_onboarding shape).
      const link = await call<{ url?: string }>("POST", "/v1/account_links", {
        account: accountId,
        refresh_url: refreshUrl,
        return_url: returnUrl,
        type: "account_onboarding",
        // Ask for everything up front so hosts aren't stopped again later.
        "collection_options[fields]": "eventually_due",
      });
      if (!link.url || !/^https:\/\/(connect|accounts)\.stripe\.com\//.test(link.url)) {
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
