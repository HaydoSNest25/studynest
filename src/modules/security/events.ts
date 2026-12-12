// The security monitor (D-048): records failed sign-ins, rate limits, refused staff
// actions and blocked visitors, spots patterns that look like an attack, and lets
// staff block an address. Recording never breaks the request it watches.
import { and, count, countDistinct, desc, eq, gt, gte, isNull, lt, or, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { auditLog, blockedIps, securityEvents, securityEventType } from "@/db/schema";

export type SecurityEventType = (typeof securityEventType.enumValues)[number];
export const KEEP_DAYS = 180;
const HOUR = 3_600_000;

export const EVENT_LABEL: Record<SecurityEventType, string> = {
  sign_in_failed: "Failed sign-in",
  code_failed: "Wrong sign-in code",
  rate_limited: "Too many attempts",
  permission_denied: "Staff action refused",
  captcha_failed: "Failed person check",
  blocked_ip: "Blocked address tried again",
  admin_signed_in: "Staff or admin signed in",
};

type Detail = Record<string, string | number | boolean | null>;

export async function recordSecurityEvent(
  db: Pick<Database, "insert">,
  e: { type: SecurityEventType; ip?: string | null; userId?: string | null; path?: string | null; detail?: Detail },
  now = new Date(),
) {
  try {
    await db.insert(securityEvents).values({
      type: e.type,
      ip: e.ip ? e.ip.slice(0, 64) : null,
      userId: e.userId ?? null,
      path: e.path ? e.path.slice(0, 200) : null,
      detail: e.detail ?? null,
      occurredAt: now,
    });
  } catch (err) {
    console.error("security event not recorded", err instanceof Error ? err.message : err);
  }
}

export async function isBlocked(db: Pick<Database, "select">, ip: string | null, now = new Date()): Promise<boolean> {
  if (!ip) return false;
  const [row] = await db
    .select({ ip: blockedIps.ip })
    .from(blockedIps)
    .where(and(eq(blockedIps.ip, ip), or(isNull(blockedIps.expiresAt), gt(blockedIps.expiresAt, now))));
  return !!row;
}

export async function blockIp(db: Database, by: string, ip: string, reason: string, days: number | null, now = new Date()) {
  const clean = ip.trim();
  if (!/^[0-9a-fA-F:.]{3,64}$/.test(clean)) throw new Error("That doesn't look like an internet address.");
  if (!reason.trim()) throw new Error("Please give a reason.");
  const expiresAt = days ? new Date(now.getTime() + days * 24 * HOUR) : null;
  await db.transaction(async (tx) => {
    await tx
      .insert(blockedIps)
      .values({ ip: clean, reason: reason.trim().slice(0, 300), blockedBy: by, expiresAt, createdAt: now })
      .onConflictDoUpdate({ target: blockedIps.ip, set: { reason: reason.trim().slice(0, 300), blockedBy: by, expiresAt } });
    await tx.insert(auditLog).values({ actorUserId: by, action: "security.ip_blocked", entityType: "ip", entityId: clean, details: { days: days ?? "until removed" } });
  });
}

export async function unblockIp(db: Database, by: string, ip: string) {
  await db.transaction(async (tx) => {
    await tx.delete(blockedIps).where(eq(blockedIps.ip, ip));
    await tx.insert(auditLog).values({ actorUserId: by, action: "security.ip_unblocked", entityType: "ip", entityId: ip, details: {} });
  });
}

export async function listBlocked(db: Pick<Database, "select">, now = new Date()) {
  return db
    .select()
    .from(blockedIps)
    .where(or(isNull(blockedIps.expiresAt), gt(blockedIps.expiresAt, now)))
    .orderBy(desc(blockedIps.createdAt));
}

export type SecurityAlert = { level: "high" | "medium"; title: string; detail: string; ip?: string };

/**
 * Patterns that look like an attack, from the last hour (sign-ins) or day (staff):
 * many failed sign-ins from one address (password guessing), failures against many
 * accounts from one address (stolen password lists), repeated wrong codes for one
 * account, and a staff member repeatedly trying things they aren't allowed to.
 */
export async function securityAlerts(db: Pick<Database, "select">, now = new Date()): Promise<SecurityAlert[]> {
  const hourAgo = new Date(now.getTime() - HOUR);
  const dayAgo = new Date(now.getTime() - 24 * HOUR);
  const alerts: SecurityAlert[] = [];

  const byIp = await db
    .select({ ip: securityEvents.ip, n: count(), accounts: countDistinct(sql`${securityEvents.detail}->>'account'`) })
    .from(securityEvents)
    .where(and(eq(securityEvents.type, "sign_in_failed"), gte(securityEvents.occurredAt, hourAgo)))
    .groupBy(securityEvents.ip);
  for (const r of byIp) {
    if (!r.ip) continue;
    if (r.accounts >= 5) alerts.push({ level: "high", ip: r.ip, title: "Many Accounts Tried from One Address", detail: `${r.n} failed sign-ins on ${r.accounts} different accounts in the last hour. This often means a stolen password list.` });
    else if (r.n >= 10) alerts.push({ level: "high", ip: r.ip, title: "Password Guessing", detail: `${r.n} failed sign-ins from one address in the last hour.` });
  }

  const codes = await db
    .select({ userId: securityEvents.userId, n: count() })
    .from(securityEvents)
    .where(and(eq(securityEvents.type, "code_failed"), gte(securityEvents.occurredAt, hourAgo)))
    .groupBy(securityEvents.userId);
  for (const r of codes) if (r.userId && r.n >= 5) alerts.push({ level: "high", title: "Repeated Wrong Sign-In Codes", detail: `${r.n} wrong codes for one account in the last hour. Someone may have their password.` });

  const denied = await db
    .select({ userId: securityEvents.userId, n: count() })
    .from(securityEvents)
    .where(and(eq(securityEvents.type, "permission_denied"), gte(securityEvents.occurredAt, dayAgo)))
    .groupBy(securityEvents.userId);
  for (const r of denied) if (r.userId && r.n >= 3) alerts.push({ level: "medium", title: "Staff Member Trying Locked Areas", detail: `${r.n} refused staff actions by one person today. Check it's expected.` });

  const [blocked] = await db.select({ n: count() }).from(securityEvents).where(and(eq(securityEvents.type, "blocked_ip"), gte(securityEvents.occurredAt, dayAgo)));
  if ((blocked?.n ?? 0) > 0) alerts.push({ level: "medium", title: "Blocked Addresses Still Trying", detail: `${blocked!.n} attempts from blocked addresses today (all refused).` });

  return alerts;
}

/** Counts by type for the last 24 hours. */
export async function securityCounts(db: Pick<Database, "select">, now = new Date()) {
  const dayAgo = new Date(now.getTime() - 24 * HOUR);
  const rows = await db.select({ type: securityEvents.type, n: count() }).from(securityEvents).where(gte(securityEvents.occurredAt, dayAgo)).groupBy(securityEvents.type);
  const out = Object.fromEntries(securityEventType.enumValues.map((t) => [t, 0])) as Record<SecurityEventType, number>;
  for (const r of rows) out[r.type] = r.n;
  return out;
}

/** Addresses with the most failures in the last 24 hours. */
export async function topAddresses(db: Pick<Database, "select">, now = new Date(), limit = 8) {
  const dayAgo = new Date(now.getTime() - 24 * HOUR);
  return db
    .select({ ip: securityEvents.ip, n: count() })
    .from(securityEvents)
    .where(and(gte(securityEvents.occurredAt, dayAgo), sql`${securityEvents.type} <> 'admin_signed_in'`, sql`${securityEvents.ip} is not null`))
    .groupBy(securityEvents.ip)
    .orderBy(desc(count()))
    .limit(limit);
}

export const EVENTS_PAGE = 50;

export async function listSecurityEvents(db: Pick<Database, "select">, page: number, type?: SecurityEventType) {
  const where = type ? eq(securityEvents.type, type) : undefined;
  const [{ n } = { n: 0 }] = await db.select({ n: count() }).from(securityEvents).where(where);
  const pages = Math.max(1, Math.ceil(n / EVENTS_PAGE));
  const p = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  const rows = await db.select().from(securityEvents).where(where).orderBy(desc(securityEvents.id)).limit(EVENTS_PAGE).offset((p - 1) * EVENTS_PAGE);
  return { rows, page: p, pages, total: n };
}

/** Daily tidy: events older than KEEP_DAYS go. */
export async function pruneSecurityEvents(db: Pick<Database, "delete">, now = new Date()) {
  await db.delete(securityEvents).where(lt(securityEvents.occurredAt, new Date(now.getTime() - KEEP_DAYS * 24 * HOUR)));
}
