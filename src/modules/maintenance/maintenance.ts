// Maintenance requests (D-049). StudyNest is a marketplace, not a property manager:
// the student logs a repair, the HOST handles it and updates the status. Staff can
// see every request for accountability only. Staff never assign trades, chase or
// close requests, so there is no staff action here on purpose.
import { and, count, desc, eq, inArray, ne } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { auditLog, bookings, listings, maintenanceRequests, users } from "@/db/schema";
import type { Role } from "@/modules/auth/roles";
import { enforce } from "@/modules/security/limits";

export class MaintenanceError extends Error {}

export const MAINTENANCE_CATEGORIES = ["plumbing", "electrical", "appliance", "heating_cooling", "pests", "locks_security", "internet", "furniture", "other"] as const;
export const CATEGORY_LABEL: Record<(typeof MAINTENANCE_CATEGORIES)[number], string> = {
  plumbing: "Plumbing or water",
  electrical: "Electrical or lights",
  appliance: "Appliance",
  heating_cooling: "Heating or cooling",
  pests: "Pests",
  locks_security: "Locks or security",
  internet: "Internet",
  furniture: "Furniture",
  other: "Something else",
};
export const URGENCY_LABEL = { urgent: "Urgent", soon: "Soon", routine: "When convenient" } as const;
export const URGENCY_HINT = {
  urgent: "Unsafe, no water, power, heating in cold weather, or can't lock the door",
  soon: "Needs fixing within a few days",
  routine: "Can wait for a convenient time",
} as const;
export const STATUS_LABEL = { open: "Logged", acknowledged: "Host has seen it", in_progress: "Being fixed", resolved: "Fixed" } as const;
type Status = keyof typeof STATUS_LABEL;
const ORDER: Status[] = ["open", "acknowledged", "in_progress", "resolved"];

type Viewer = { id: string; roles: readonly Role[] };
const isStaff = (roles: readonly Role[]) => roles.includes("staff") || roles.includes("admin");

export const createSchema = z.object({
  bookingId: z.coerce.number().int().positive(),
  category: z.enum(MAINTENANCE_CATEGORIES, { error: "Choose what needs fixing." }),
  urgency: z.enum(["urgent", "soon", "routine"], { error: "Choose how urgent it is." }),
  description: z.string().trim().min(10, "Describe the problem (at least 10 characters).").max(2000, "Keep it under 2,000 characters."),
});

/** The student on a live stay logs a repair for their host. */
export async function createRequest(db: Database, studentId: string, input: z.infer<typeof createSchema>, now = new Date()) {
  await enforce(db, "maintenance", studentId, (m) => new MaintenanceError(m), now);
  const [b] = await db.select().from(bookings).where(eq(bookings.id, input.bookingId));
  if (!b || b.studentId !== studentId) throw new MaintenanceError("That booking isn't there.");
  if (b.status !== "confirmed") throw new MaintenanceError("Repairs can be logged during a confirmed stay.");
  const [row] = await db
    .insert(maintenanceRequests)
    .values({ bookingId: b.id, studentId, hostId: b.hostId, category: input.category, urgency: input.urgency, description: input.description, createdAt: now, updatedAt: now })
    .returning();
  await db.insert(auditLog).values({ actorUserId: studentId, action: "maintenance.logged", entityType: "maintenance_request", entityId: String(row!.id), details: { category: input.category, urgency: input.urgency } });
  return row!;
}

export const updateSchema = z.object({
  requestId: z.coerce.number().int().positive(),
  status: z.enum(["acknowledged", "in_progress", "resolved"], { error: "Choose a status." }),
  note: z.string().trim().max(1000, "Keep the note under 1,000 characters.").optional().transform((v) => v || undefined),
});

/** The host moves a request forward (never backwards) and can leave a note for the student. */
export async function updateRequest(db: Database, hostId: string, input: { requestId: number; status: z.infer<typeof updateSchema>["status"]; note?: string }, now = new Date()) {
  return db.transaction(async (tx) => {
    const [r] = await tx.select().from(maintenanceRequests).where(eq(maintenanceRequests.id, input.requestId)).for("update");
    if (!r || r.hostId !== hostId) throw new MaintenanceError("That request isn't there.");
    if (r.status === "resolved") throw new MaintenanceError("That request is already marked fixed.");
    if (ORDER.indexOf(input.status) < ORDER.indexOf(r.status)) throw new MaintenanceError("A request can only move forward.");
    const [updated] = await tx
      .update(maintenanceRequests)
      .set({
        status: input.status,
        hostNote: input.note ?? r.hostNote,
        acknowledgedAt: r.acknowledgedAt ?? now,
        resolvedAt: input.status === "resolved" ? now : null,
        updatedAt: now,
      })
      .where(eq(maintenanceRequests.id, r.id))
      .returning();
    await tx.insert(auditLog).values({ actorUserId: hostId, action: "maintenance.updated", entityType: "maintenance_request", entityId: String(r.id), details: { from: r.status, to: input.status } });
    return updated!;
  });
}

/** Requests on one booking, for its student, its host, or staff. */
export async function requestsForBooking(db: Database, viewer: Viewer, bookingId: number) {
  const rows = await db.select().from(maintenanceRequests).where(eq(maintenanceRequests.bookingId, bookingId)).orderBy(desc(maintenanceRequests.createdAt));
  if (isStaff(viewer.roles)) return rows;
  return rows.filter((r) => r.studentId === viewer.id || r.hostId === viewer.id);
}

/** Open requests for a host, across their bookings (for the host dashboard). */
export async function openCountForHost(db: Database, hostId: string) {
  const [r] = await db.select({ n: count() }).from(maintenanceRequests).where(and(eq(maintenanceRequests.hostId, hostId), ne(maintenanceRequests.status, "resolved")));
  return r?.n ?? 0;
}

/** Read-only list for staff. Accountability only: how long hosts take, and patterns. */
export async function listForStaff(db: Database, filter: { status?: "open" | "resolved" } = {}) {
  const where = filter.status === "resolved" ? eq(maintenanceRequests.status, "resolved") : filter.status === "open" ? inArray(maintenanceRequests.status, ["open", "acknowledged", "in_progress"]) : undefined;
  const rows = await db
    .select({ r: maintenanceRequests, title: listings.title, town: listings.town, host: users.name, hostAccount: users.accountNumber })
    .from(maintenanceRequests)
    .innerJoin(bookings, eq(bookings.id, maintenanceRequests.bookingId))
    .innerJoin(listings, eq(listings.id, bookings.listingId))
    .innerJoin(users, eq(users.id, maintenanceRequests.hostId))
    .where(where)
    .orderBy(desc(maintenanceRequests.createdAt))
    .limit(1000);
  return rows;
}

/** Days from logging to the host first responding, and to fixed. Null while waiting. */
export function responseTimes(r: Pick<typeof maintenanceRequests.$inferSelect, "createdAt" | "acknowledgedAt" | "resolvedAt">) {
  const days = (a: Date, b: Date | null) => (b ? Math.max(0, Math.round(((b.getTime() - a.getTime()) / 86_400_000) * 10) / 10) : null);
  return { toRespond: days(r.createdAt, r.acknowledgedAt), toFix: days(r.createdAt, r.resolvedAt) };
}
