// Back-office operations. Every change records who made it in the audit log, in
// the same transaction, so the log can't miss an action. Callers check the
// person's role first (see src/app/admin/actions.ts).
import { count, desc, eq, ilike, inArray, lt, or, sql } from "drizzle-orm";
import { normaliseAccountNumber } from "@/modules/accounts/accounts";
import { z } from "zod";
import type { Database } from "@/db/client";
import {
  auditLog,
  commercialSettings,
  enquiries,
  enquiryStatus,
  hostProfiles,
  sessions,
  userRoles,
  users,
  userStatus,
} from "@/db/schema";
import type { CommercialSettingKey } from "@/modules/settings/commercial-settings";
import { getRoles, grantRole, revokeRole, type Role } from "@/modules/auth/roles";

export class AdminError extends Error {}

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
async function audit(
  tx: Tx | Database,
  actorUserId: string,
  action: string,
  entityType: string,
  entityId: string,
  details?: Record<string, unknown>,
) {
  await tx.insert(auditLog).values({ actorUserId, action, entityType, entityId, details });
}

// ---- Enquiries ----

export type EnquiryStatus = (typeof enquiryStatus.enumValues)[number];

export async function listEnquiries(db: Database, status?: EnquiryStatus) {
  return db
    .select()
    .from(enquiries)
    .where(status ? eq(enquiries.status, status) : undefined)
    .orderBy(desc(enquiries.createdAt))
    .limit(200);
}

export async function getEnquiry(db: Database, id: number) {
  const [row] = await db.select().from(enquiries).where(eq(enquiries.id, id));
  return row ?? null;
}

export async function setEnquiryStatus(db: Database, input: { id: number; status: EnquiryStatus; actorId: string }) {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .update(enquiries)
      .set({ status: input.status })
      .where(eq(enquiries.id, input.id))
      .returning({ id: enquiries.id });
    if (!row) throw new AdminError("That enquiry no longer exists.");
    await audit(tx, input.actorId, "enquiry.status_changed", "enquiry", String(input.id), { status: input.status });
  });
}

export async function countNewEnquiries(db: Database) {
  const [row] = await db.select({ n: count() }).from(enquiries).where(eq(enquiries.status, "new"));
  return row?.n ?? 0;
}

// ---- Users ----

export async function listUsers(db: Database, search = "") {
  const q = search.trim();
  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      accountNumber: users.accountNumber,
      status: users.status,
      emailVerified: users.emailVerified,
      twoFactorEnabled: users.twoFactorEnabled,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(q && normaliseAccountNumber(q) ? eq(users.accountNumber, normaliseAccountNumber(q)!) : q ? or(ilike(users.email, `%${q.replace(/[%_\\]/g, "\\$&")}%`), ilike(users.name, `%${q.replace(/[%_\\]/g, "\\$&")}%`)) : undefined)
    .orderBy(desc(users.createdAt))
    .limit(200);
  const roleRows = rows.length
    ? await db.select().from(userRoles).where(inArray(userRoles.userId, rows.map((r) => r.id)))
    : [];
  return rows.map((r) => ({
    ...r,
    roles: roleRows.filter((x) => x.userId === r.id).map((x) => x.role).sort() as Role[],
  }));
}

export async function setUserStatus(
  db: Database,
  input: { userId: string; status: (typeof userStatus.enumValues)[number]; actorId: string },
) {
  if (input.userId === input.actorId) throw new AdminError("You can't change the status of your own account.");
  const [theirs, mine] = await Promise.all([getRoles(db, input.userId), getRoles(db, input.actorId)]);
  if (theirs.includes("owner") && !mine.includes("owner")) throw new AdminError("Only an owner can change an owner's account.");
  await db.transaction(async (tx) => {
    const [row] = await tx
      .update(users)
      .set({ status: input.status, updatedAt: new Date() })
      .where(eq(users.id, input.userId))
      .returning({ id: users.id });
    if (!row) throw new AdminError("That account no longer exists.");
    // Suspending signs the person out everywhere immediately.
    if (input.status !== "active") await tx.delete(sessions).where(eq(sessions.userId, input.userId));
    await audit(tx, input.actorId, "user.status_changed", "user", input.userId, { status: input.status });
  });
}

/**
 * Role changes from the admin area (D-057). Owners hold "admin" too. Only an owner
 * can make or remove admins and owners; admins can't change an owner at all; there is
 * always at least one owner (once one exists) and one admin.
 */
export async function changeRole(
  db: Database,
  input: { userId: string; role: Role; action: "grant" | "revoke"; actorId: string },
) {
  const [theirs, mine] = await Promise.all([getRoles(db, input.userId), getRoles(db, input.actorId)]);
  const iAmOwner = mine.includes("owner");
  if (!mine.includes("admin")) throw new AdminError("Only an admin can change roles.");
  if ((input.role === "admin" || input.role === "owner") && !iAmOwner) {
    throw new AdminError("Only an owner can make or remove admins and owners.");
  }
  if (theirs.includes("owner") && !iAmOwner) throw new AdminError("Only an owner can change an owner's account.");
  if (input.action === "revoke" && input.role === "owner") {
    if (input.userId === input.actorId) throw new AdminError("You can't remove your own owner role. Ask another owner.");
    const [row] = await db.select({ n: count() }).from(userRoles).where(eq(userRoles.role, "owner"));
    if ((row?.n ?? 0) <= 1) throw new AdminError("StudyNest must always have at least one owner.");
  }
  if (input.action === "revoke" && input.role === "admin") {
    if (input.userId === input.actorId) throw new AdminError("You can't remove your own administrator role.");
    if (theirs.includes("owner")) throw new AdminError("Remove their owner role first.");
    const [row] = await db.select({ n: count() }).from(userRoles).where(eq(userRoles.role, "admin"));
    if ((row?.n ?? 0) <= 1) throw new AdminError("StudyNest must always have at least one administrator.");
  }
  const via = "admin area";
  if (input.action === "grant") {
    // An owner is always an admin as well.
    if (input.role === "owner") await grantRole(db, { userId: input.userId, role: "admin", grantedBy: input.actorId, via });
    await grantRole(db, { userId: input.userId, role: input.role, grantedBy: input.actorId, via });
  } else await revokeRole(db, { userId: input.userId, role: input.role, revokedBy: input.actorId, via });
  return getRoles(db, input.userId);
}

/** How many owners there are. While there are none, any admin may claim it once. */
export async function ownerCount(db: Pick<Database, "select">): Promise<number> {
  const [row] = await db.select({ n: count() }).from(userRoles).where(eq(userRoles.role, "owner"));
  return row?.n ?? 0;
}

/** First-time setup: the first admin to claim it becomes the owner. Refused once an owner exists. */
export async function claimOwnership(db: Database, actorId: string) {
  const mine = await getRoles(db, actorId);
  if (!mine.includes("admin")) throw new AdminError("Only an admin can become the owner.");
  await db.transaction(async (tx) => {
    // Lock so two admins can't both claim at once.
    await tx.execute(sql`lock table user_roles in share row exclusive mode`);
    const [row] = await tx.select({ n: count() }).from(userRoles).where(eq(userRoles.role, "owner"));
    if ((row?.n ?? 0) > 0) throw new AdminError("StudyNest already has an owner. Ask them to make you one.");
    await grantRole(tx as unknown as Database, { userId: actorId, role: "owner", grantedBy: actorId, via: "first owner claim" });
  });
}

// ---- Commercial settings ----

export const settingChangeSchema = z.object({
  key: z.enum(["management_fee_bps", "gst_rate_bps"]),
  percent: z
    .string()
    .trim()
    .regex(/^\d{1,3}(\.\d{1,2})?$/, "Enter a percentage like 13 or 12.5.")
    .transform((v) => Math.round(Number(v) * 100))
    .pipe(z.number().int().min(0).max(10000, "Can't be more than 100%.")),
  effectiveFrom: z.coerce.date({ error: "Choose the date the change starts." }),
  reason: z.string().trim().min(5, "Explain the change in a few words.").max(500),
});

export async function settingsHistory(db: Database) {
  return db
    .select({
      id: commercialSettings.id,
      key: commercialSettings.key,
      valueBps: commercialSettings.valueBps,
      effectiveFrom: commercialSettings.effectiveFrom,
      reason: commercialSettings.reason,
      createdAt: commercialSettings.createdAt,
      createdBy: users.name,
    })
    .from(commercialSettings)
    .leftJoin(users, eq(users.id, commercialSettings.createdBy))
    .orderBy(commercialSettings.key, desc(commercialSettings.effectiveFrom));
}

/** Adds a new version of a fee or rate. History is never edited, and changes can't be backdated. */
export async function scheduleSettingChange(
  db: Database,
  input: { key: CommercialSettingKey; valueBps: number; effectiveFrom: Date; reason: string; actorId: string },
  now: Date = new Date(),
) {
  if (input.effectiveFrom.getTime() < now.getTime() - 60_000) {
    throw new AdminError("Changes can't start in the past. Choose today or a later date.");
  }
  await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(commercialSettings)
      .values({
        key: input.key,
        valueBps: input.valueBps,
        effectiveFrom: input.effectiveFrom,
        reason: input.reason,
        createdBy: input.actorId,
      })
      .onConflictDoNothing()
      .returning({ id: commercialSettings.id });
    if (!row) throw new AdminError("There's already a change for that setting starting at that moment.");
    await audit(tx, input.actorId, "setting.scheduled", "commercial_setting", String(row.id), {
      key: input.key,
      valueBps: input.valueBps,
      effectiveFrom: input.effectiveFrom.toISOString(),
    });
  });
}

// ---- Activity log ----

export const ACTIVITY_PAGE = 50;

/** One page of the activity log, newest first, with the total for page links. */
export async function listActivityPage(db: Database, page: number) {
  const [{ n } = { n: 0 }] = await db.select({ n: count() }).from(auditLog);
  const pages = Math.max(1, Math.ceil(n / ACTIVITY_PAGE));
  const p = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  const rows = await db
    .select({
      id: auditLog.id,
      occurredAt: auditLog.occurredAt,
      action: auditLog.action,
      details: auditLog.details,
      actorName: users.name,
    })
    .from(auditLog)
    .leftJoin(users, eq(users.id, auditLog.actorUserId))
    .orderBy(desc(auditLog.id))
    .limit(ACTIVITY_PAGE)
    .offset((p - 1) * ACTIVITY_PAGE);
  return { rows, page: p, pages, total: n };
}

export async function listActivity(db: Database, beforeId?: number) {
  return db
    .select({
      id: auditLog.id,
      occurredAt: auditLog.occurredAt,
      action: auditLog.action,
      entityType: auditLog.entityType,
      entityId: auditLog.entityId,
      details: auditLog.details,
      actorName: users.name,
      actorEmail: users.email,
    })
    .from(auditLog)
    .leftJoin(users, eq(users.id, auditLog.actorUserId))
    .where(beforeId ? lt(auditLog.id, beforeId) : undefined)
    .orderBy(desc(auditLog.id))
    .limit(100);
}

export async function dashboardCounts(db: Database) {
  const [row] = await db
    .select({
      newEnquiries: sql<number>`(select count(*)::int from ${enquiries} where ${enquiries.status} = 'new')`,
      hostsToReview: sql<number>`(select count(*)::int from ${hostProfiles} where ${hostProfiles.status} = 'submitted')`,
      listingsToReview: sql<number>`(select count(*)::int from listings where status = 'submitted')`,
      placesLive: sql<number>`(select coalesce(sum(student_places), 0)::int from listings where status = 'approved')`,
      users: sql<number>`(select count(*)::int from ${users})`,
      hosts: sql<number>`(select count(*)::int from ${userRoles} where ${userRoles.role} = 'host')`,
      students: sql<number>`(select count(*)::int from ${userRoles} where ${userRoles.role} = 'student')`,
    })
    .from(sql`(select 1) as one`);
  return row!;
}
