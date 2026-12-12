// National Crime Check client (D-076). NCC's consumer API: HTTPS + JSON, HTTP Basic auth
// with our API key and secret. Creating a check returns NCC's check id and a
// "continue URL" where the host fills in their details and proves who they are with NCC
// (not us). NCC tells us about progress by webhook; staff then read the result in NCC's
// dashboard and record only the outcome and date here. Test-mode keys create test
// records that never reach police. Docs: help.nationalcrimecheck.com.au/api-keys/api-guide
import { timingSafeEqual } from "node:crypto";
import type { Env } from "@/lib/env";

export const NCC_API = "https://api.nationalcrimecheck.com.au/consumer_v1.5";

export class NccError extends Error {}

export type NccClient = {
  createCheck(person: { firstName: string; lastName: string; email: string }): Promise<{ externalRef: string; inviteUrl: string }>;
};

type Fetch = typeof fetch;

export function nccClient(env: Pick<Env, "NCC_API_KEY" | "NCC_API_SECRET" | "NCC_WEBHOOK_TOKEN" | "NCC_CHECK_TYPE">, doFetch: Fetch = fetch): NccClient | null {
  if (!env.NCC_API_KEY || !env.NCC_API_SECRET || !env.NCC_WEBHOOK_TOKEN) return null;
  const auth = `Basic ${Buffer.from(`${env.NCC_API_KEY}:${env.NCC_API_SECRET}`).toString("base64")}`;
  return {
    async createCheck(person) {
      const res = await doFetch(`${NCC_API}/checks/create`, {
        method: "POST",
        headers: { authorization: auth, "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          first_name: person.firstName,
          last_name: person.lastName,
          email: person.email,
          type: env.NCC_CHECK_TYPE,
          reason: "Host of student accommodation (StudyNest)",
        }),
        signal: AbortSignal.timeout(15_000),
      });
      const data = (await res.json().catch(() => ({}))) as { id?: unknown; continue_url?: unknown; message?: unknown };
      if (res.status === 409) throw new NccError("National Crime Check already has a check for this person. Our team will sort it out.");
      if (!res.ok) {
        console.error(`NCC create check failed: HTTP ${res.status}${typeof data.message === "string" ? ` ${data.message.slice(0, 200)}` : ""}`);
        throw new NccError("National Crime Check couldn't start your check just now. Please try again soon.");
      }
      if ((typeof data.id !== "number" && typeof data.id !== "string") || typeof data.continue_url !== "string" || !/^https:\/\//.test(data.continue_url)) {
        throw new NccError("National Crime Check sent an unexpected answer. Please try again soon.");
      }
      return { externalRef: String(data.id), inviteUrl: data.continue_url };
    },
  };
}

/** True when the webhook carries the Authorization header we gave NCC ("Bearer <token>" or the token alone). */
export function nccWebhookAuthorised(header: string | null, token: string | undefined): boolean {
  if (!header || !token) return false;
  const given = header.startsWith("Bearer ") ? header.slice(7).trim() : header.trim();
  const a = Buffer.from(given);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

export type NccUpdate = { externalRef: string; status: string; kind: "progress" | "ready" | "cancelled" };

/**
 * Reads NCC's webhook body. Only the check id and a status word are used; anything else
 * (names, results) is ignored and never stored. Returns null when the body has neither.
 */
export function parseNccWebhook(body: unknown): NccUpdate | null {
  if (!body || typeof body !== "object") return null;
  const o = body as Record<string, unknown>;
  const nested = (k: string) => (o[k] && typeof o[k] === "object" ? (o[k] as Record<string, unknown>) : null);
  const check = nested("check") ?? nested("data") ?? o;
  const rawId = check.id ?? check.check_id ?? o.check_id ?? o.id;
  const rawStatus = check.status ?? o.status ?? o.event ?? o.type;
  if ((typeof rawId !== "string" && typeof rawId !== "number") || typeof rawStatus !== "string") return null;
  const status = rawStatus.replace(/[^\w .-]/g, "").slice(0, 60);
  const word = status.toLowerCase();
  const kind = /cancel|withdraw|expire|delete/.test(word) ? "cancelled" : /complete|finalis|finaliz|result|dispatch|ready|closed/.test(word) ? "ready" : "progress";
  return { externalRef: String(rawId), status, kind };
}
