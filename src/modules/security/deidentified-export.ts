// De-identified security export (D-057). For sharing with an outside IT or security
// adviser without handing over anyone's identity:
// - addresses and accounts become pseudonyms from a fresh random key each export, so
//   rows in one file can be linked to each other but never to a person or to another file;
// - times are rounded down to the hour;
// - ids in paths become ":id", and only number/true-false details are kept (no browser
//   strings, no email fingerprints).
import { createHmac, randomBytes } from "node:crypto";
import { and, asc, gte } from "drizzle-orm";
import type { Database } from "@/db/client";
import { securityEvents } from "@/db/schema";
import { toCsv } from "@/modules/exports/csv";
import { EVENT_LABEL, type SecurityEventType } from "./events";

type Event = { type: SecurityEventType; ip: string | null; userId: string | null; path: string | null; detail: Record<string, unknown> | null; occurredAt: Date };

export function pseudonym(key: Buffer, prefix: string, value: string | null): string {
  if (!value) return "";
  return `${prefix}-${createHmac("sha256", key).update(value).digest("hex").slice(0, 10)}`;
}

export function scrubPath(path: string | null): string {
  if (!path) return "";
  return path
    .split("?")[0]!
    .split("/")
    .map((seg) => (/^\d+$/.test(seg) || /^[A-Za-z0-9_-]{16,}$/.test(seg) || seg.includes("@") ? ":id" : seg))
    .join("/");
}

export function scrubDetail(detail: Record<string, unknown> | null): string {
  if (!detail) return "";
  return Object.entries(detail)
    .filter(([, v]) => typeof v === "number" || typeof v === "boolean")
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
}

export function hourOf(d: Date): string {
  const h = new Date(d);
  h.setUTCMinutes(0, 0, 0);
  return h.toISOString().replace(":00.000Z", "Z");
}

export function deidentifiedCsv(events: Event[], key: Buffer = randomBytes(32)): string {
  return toCsv(events, [
    { header: "Hour (UTC)", value: (e) => hourOf(e.occurredAt) },
    { header: "Event", value: (e) => EVENT_LABEL[e.type] },
    { header: "Event code", value: (e) => e.type },
    { header: "Address (pseudonym)", value: (e) => pseudonym(key, "addr", e.ip) },
    { header: "Account (pseudonym)", value: (e) => pseudonym(key, "acct", e.userId) },
    { header: "Area", value: (e) => scrubPath(e.path) },
    { header: "Details", value: (e) => scrubDetail(e.detail) },
  ]);
}

export async function securityEventsSince(db: Pick<Database, "select">, days: number, now = new Date()) {
  return db
    .select({ type: securityEvents.type, ip: securityEvents.ip, userId: securityEvents.userId, path: securityEvents.path, detail: securityEvents.detail, occurredAt: securityEvents.occurredAt })
    .from(securityEvents)
    .where(and(gte(securityEvents.occurredAt, new Date(now.getTime() - days * 86_400_000))))
    .orderBy(asc(securityEvents.occurredAt))
    .limit(50_000);
}
