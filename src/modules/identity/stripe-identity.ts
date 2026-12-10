// Host photo ID with Stripe Identity (D-011): the host photographs their ID and
// takes a selfie on Stripe's own page. We read back only what we need to decide
// (did it pass, does the name match the account, are they 18 or over) and store
// those yes/no answers. ID images and numbers stay with Stripe.
import { StripeError, stripeCaller } from "@/modules/payouts/stripe";

export type IdentityStatus = "requires_input" | "processing" | "verified" | "canceled";

export type IdentitySession = {
  id: string;
  livemode: boolean;
  status: IdentityStatus;
  url: string | null; // Stripe's page; only while the host still needs to do something
  lastErrorCode: string | null;
};

export type VerifiedPerson = { firstName: string; lastName: string; dob: { day: number; month: number; year: number } | null };

export type StripeIdentity = {
  createSession(input: { userId: string; returnUrl: string }): Promise<IdentitySession>;
  retrieveSession(id: string): Promise<IdentitySession>;
  /** Only for a verified session: the name and date of birth Stripe read from the ID. Never stored. */
  verifiedPerson(id: string): Promise<VerifiedPerson>;
};

type RawSession = {
  id: string;
  livemode: boolean;
  status: string;
  url?: string | null;
  last_error?: { code?: string | null } | null;
  verified_outputs?: {
    first_name?: string | null;
    last_name?: string | null;
    dob?: { day?: number | null; month?: number | null; year?: number | null } | null;
  } | null;
};

const SESSION_ID = /^vs_[A-Za-z0-9]+$/;
const STATUSES: IdentityStatus[] = ["requires_input", "processing", "verified", "canceled"];

function toSession(raw: RawSession): IdentitySession {
  if (!SESSION_ID.test(raw.id)) throw new StripeError("Stripe returned an unexpected session id", 502);
  if (!STATUSES.includes(raw.status as IdentityStatus)) throw new StripeError("Stripe returned an unexpected status", 502);
  const url = raw.url && raw.url.startsWith("https://verify.stripe.com/") ? raw.url : null;
  return {
    id: raw.id,
    livemode: raw.livemode === true,
    status: raw.status as IdentityStatus,
    url,
    lastErrorCode: raw.last_error?.code ?? null,
  };
}

export function stripeIdentity(secretKey: string, fetchImpl: typeof fetch = fetch): StripeIdentity {
  const call = stripeCaller(secretKey, fetchImpl);
  const checkId = (id: string) => {
    if (!SESSION_ID.test(id)) throw new StripeError("Invalid session id", 400);
  };
  return {
    async createSession({ userId, returnUrl }) {
      return toSession(
        await call<RawSession>("POST", "/v1/identity/verification_sessions", {
          type: "document",
          "options[document][require_matching_selfie]": "true",
          "options[document][require_live_capture]": "true",
          "options[document][allowed_types][0]": "driving_license",
          "options[document][allowed_types][1]": "passport",
          "options[document][allowed_types][2]": "id_card",
          client_reference_id: userId,
          "metadata[studynest_user_id]": userId,
          return_url: returnUrl,
        }),
      );
    },
    async retrieveSession(id) {
      checkId(id);
      return toSession(await call<RawSession>("GET", `/v1/identity/verification_sessions/${id}`));
    },
    async verifiedPerson(id) {
      checkId(id);
      const raw = await call<RawSession>("GET", `/v1/identity/verification_sessions/${id}?expand[]=verified_outputs`);
      if (raw.status !== "verified" || !raw.verified_outputs) throw new StripeError("Session is not verified", 409);
      const o = raw.verified_outputs;
      const dob = o.dob?.day && o.dob.month && o.dob.year ? { day: o.dob.day, month: o.dob.month, year: o.dob.year } : null;
      return { firstName: o.first_name ?? "", lastName: o.last_name ?? "", dob };
    },
  };
}

// ---- Rules (pure, unit tested) ----

const simplify = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

/**
 * Does the name on the ID match the legal name the host gave us? Surnames must
 * match exactly (ignoring case, accents, hyphens and spaces). The ID's first
 * names must include the host's first name, so "Mary Jane" on an ID matches "Mary".
 */
export function namesMatch(id: { firstName: string; lastName: string }, account: { givenName: string | null; familyName: string | null }) {
  const idLast = simplify(id.lastName).join("");
  const accountLast = simplify(account.familyName ?? "").join("");
  const idFirst = simplify(id.firstName);
  const accountFirst = simplify(account.givenName ?? "")[0];
  return idLast.length > 0 && idLast === accountLast && accountFirst !== undefined && idFirst.includes(accountFirst);
}

export function isAdult(dob: { day: number; month: number; year: number } | null, today = new Date()) {
  if (!dob) return false;
  const y = today.getUTCFullYear() - dob.year;
  const beforeBirthday = today.getUTCMonth() + 1 < dob.month || (today.getUTCMonth() + 1 === dob.month && today.getUTCDate() < dob.day);
  return (beforeBirthday ? y - 1 : y) >= 18;
}
