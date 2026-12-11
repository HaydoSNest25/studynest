// Our own error log (D-038). Every server error is grouped (same message and page = one
// row with a count), scrubbed of personal details, and shown to staff at Admin > Errors.
// The daily job emails the team about new ones.
import { createHash } from "node:crypto";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { auditLog, errorEvents } from "@/db/schema";
import type { Role } from "@/modules/auth/roles";

/** Removes things that could identify a person or unlock something, before anything is stored. */
export function scrub(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]")
    .replace(/\b(?:(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{8,}|re_[A-Za-z0-9]{8,}_[A-Za-z0-9]{8,}|re_[A-Za-z0-9]{16,}|whsec_[A-Za-z0-9]{8,}|AC[a-f0-9]{32}|AIza[\w-]{30,})/g, "[key]")
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, "[token]")
    .replace(/\+?\d[\d\s-]{7,}\d/g, "[number]")
    .replace(/(password|secret|token)=\S+/gi, "$1=[hidden]")
    .slice(0, 500);
}

/** Numbers and ids in paths vary per person; group by the page, not the id. */
export function normaliseRoute(path: string): string {
  return (path.split("?")[0] ?? "/").replace(/\/\d+(?=\/|$)/g, "/[id]").replace(/\/[A-Za-z0-9_-]{20,}(?=\/|$)/g, "/[token]").slice(0, 200);
}

/** Next.js uses thrown errors for redirects and "not found"; those aren't problems. */
export function isControlFlow(error: unknown): boolean {
  const digest = typeof error === "object" && error !== null && "digest" in error ? String((error as { digest: unknown }).digest) : "";
  return digest.startsWith("NEXT_REDIRECT") || digest.startsWith("NEXT_HTTP_ERROR_FALLBACK") || digest === "NEXT_NOT_FOUND" || digest.startsWith("DYNAMIC_SERVER_USAGE");
}

export async function recordError(db: Database, input: { error: unknown; path: string; kind: string }, now = new Date()) {
  if (isControlFlow(input.error)) return;
  const raw = input.error instanceof Error ? `${input.error.name}: ${input.error.message}` : String(input.error);
  const message = scrub(raw);
  const route = normaliseRoute(input.path);
  const digest = typeof input.error === "object" && input.error !== null && "digest" in input.error ? String((input.error as { digest: unknown }).digest).slice(0, 100) : null;
  const fingerprint = createHash("sha256").update(`${input.kind}|${route}|${message.replace(/\d+/g, "#")}`).digest("hex");
  await db
    .insert(errorEvents)
    .values({ fingerprint, message, route, kind: input.kind.slice(0, 20), digest, firstSeen: now, lastSeen: now })
    .onConflictDoUpdate({
      target: errorEvents.fingerprint,
      set: { count: sql`${errorEvents.count} + 1`, lastSeen: now, digest, resolvedAt: null, resolvedBy: null },
    });
}

export async function openErrors(db: Database, limit = 100) {
  return db.select().from(errorEvents).where(isNull(errorEvents.resolvedAt)).orderBy(desc(errorEvents.lastSeen)).limit(limit);
}

export async function resolveError(db: Database, staff: { id: string; roles: readonly Role[] }, id: number, now = new Date()) {
  if (!staff.roles.includes("staff") && !staff.roles.includes("admin")) throw new Error("Only the team can do that.");
  await db.transaction(async (tx) => {
    await tx.update(errorEvents).set({ resolvedAt: now, resolvedBy: staff.id }).where(eq(errorEvents.id, id));
    await tx.insert(auditLog).values({ actorUserId: staff.id, action: "error.resolved", entityType: "error", entityId: String(id) });
  });
}

/** Open errors the team hasn't been emailed about yet; marks them as notified. */
export async function takeUnnotified(db: Database, now = new Date()) {
  return db
    .update(errorEvents)
    .set({ notifiedAt: now })
    .where(and(isNull(errorEvents.resolvedAt), isNull(errorEvents.notifiedAt)))
    .returning({ message: errorEvents.message, route: errorEvents.route, count: errorEvents.count });
}
