// Rate limits for everyday actions (messages, applications, reports, uploads,
// the contact form). Logins already have their own limits in Better Auth.
// Fixed windows counted in the database, so limits hold across server instances.
import { lt, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { actionLimits } from "@/db/schema";
import { recordSecurityEvent } from "./events";

export const LIMITS = {
  contact: { max: 5, seconds: 60 * 60, message: "You've sent a few enquiries already. Please wait an hour, or email us." },
  message: { max: 30, seconds: 10 * 60, message: "You're sending messages very quickly. Please wait a few minutes." },
  enquiry: { max: 10, seconds: 60 * 60, message: "You've asked a lot of hosts in a short time. Please wait an hour." },
  application: { max: 10, seconds: 24 * 60 * 60, message: "You can apply for up to 10 rooms a day. Please try again tomorrow." },
  problem: { max: 5, seconds: 60 * 60, message: "You've reported several problems already. Our team will be in touch. If anyone is in danger, call 000." },
  maintenance: { max: 10, seconds: 24 * 60 * 60, message: "You've logged a lot of repairs today. Your host can see them all. If anyone is in danger, call 000." },
  review: { max: 10, seconds: 24 * 60 * 60, message: "Too many reviews today. Please try again tomorrow." },
  upload: { max: 30, seconds: 60 * 60, message: "Too many uploads in a short time. Please wait an hour." },
  offer: { max: 20, seconds: 24 * 60 * 60, message: "You've made a lot of offers today. Please try again tomorrow." },
  sms: { max: 5, seconds: 60 * 60, message: "Too many text messages. Please wait an hour, or use another way to sign in." },
  travel: { max: 20, seconds: 60 * 60, message: "You've looked up a lot of addresses. Please wait an hour." },
  search: { max: 120, seconds: 60, message: "Too many searches. Please wait a minute." },
  translate: { max: 300, seconds: 10 * 60, message: "Too many translation requests. Please wait a few minutes." },
} as const;

export type LimitedAction = keyof typeof LIMITS;

export class RateLimitError extends Error {}

/** Counts one use of `action` by `who`. Returns false once the window's limit is reached. */
export async function allow(db: Database, action: LimitedAction, who: string, now = new Date()): Promise<boolean> {
  const { max, seconds } = LIMITS[action];
  const windowMs = seconds * 1000;
  const windowStart = new Date(Math.floor(now.getTime() / windowMs) * windowMs);
  const key = `${action}:${who.slice(0, 200)}`;
  const [row] = await db
    .insert(actionLimits)
    .values({ key, windowStart, count: 1 })
    .onConflictDoUpdate({
      target: actionLimits.key,
      set: {
        count: sql`case when ${actionLimits.windowStart} < excluded.window_start then 1 else ${actionLimits.count} + 1 end`,
        windowStart: sql`greatest(${actionLimits.windowStart}, excluded.window_start)`,
      },
    })
    .returning({ count: actionLimits.count });
  // Tidy rows from old windows now and then (about 1 call in 50).
  if (Math.random() < 0.02) await db.delete(actionLimits).where(lt(actionLimits.windowStart, new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000)));
  const used = row?.count ?? 1;
  // The first refusal in a window shows in the security monitor (D-048).
  if (used === max + 1) {
    const isIp = /^[0-9a-fA-F:.]{3,64}$/.test(who) && /[.:]/.test(who);
    await recordSecurityEvent(db, { type: "rate_limited", ip: isIp ? who : null, userId: isIp ? null : who, path: action }, now);
  }
  return used <= max;
}

/** Like allow(), but throws (by default a RateLimitError) with a friendly message. */
export async function enforce(db: Database, action: LimitedAction, who: string, makeError: (message: string) => Error = (m) => new RateLimitError(m), now = new Date()): Promise<void> {
  if (!(await allow(db, action, who, now))) throw makeError(LIMITS[action].message);
}
