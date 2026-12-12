// Bonds and security deposits (D-075). StudyNest never takes or holds the money. We
// keep a record both people can see: how much, who holds it, the bond authority's
// reference once lodged, and how it was paid back. The host is reminded (and staff
// see it at Admin > Bookings) when a bond paid to them hasn't been lodged in time.
import { and, asc, eq, inArray, lt } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { auditLog, bookingBonds, bookings, listings } from "@/db/schema";
import type { AuState } from "@/lib/au-states";
import { BOND_RULES, bondHeldBy, lodgeBy } from "@/lib/tenancy-rules";
import type { Role } from "@/modules/auth/roles";
import { sydneyToday } from "@/modules/ledger/ledger";

export class BondError extends Error {}
export type Bond = typeof bookingBonds.$inferSelect;
type Viewer = { id: string; roles: readonly Role[] };

const isStaff = (roles: readonly Role[]) => roles.includes("staff") || roles.includes("admin");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date.");

/** The rule that applies to this bond, and who holds it. */
export function bondFacts(b: Pick<Bond, "kind" | "state">) {
  const rule = BOND_RULES[b.state as AuState] ?? BOND_RULES.NSW;
  return { rule, heldBy: bondHeldBy(b.kind, rule) };
}

async function load(db: Database, viewer: Viewer, bookingId: number) {
  const [row] = await db.select({ bond: bookingBonds, hostId: bookings.hostId, studentId: bookings.studentId }).from(bookingBonds).innerJoin(bookings, eq(bookings.id, bookingBonds.bookingId)).where(eq(bookingBonds.bookingId, bookingId));
  if (!row) return null;
  const role = row.hostId === viewer.id ? "host" : row.studentId === viewer.id ? "student" : isStaff(viewer.roles) ? "staff" : null;
  return role ? { ...row, role } : null;
}

export async function bondForBooking(db: Database, viewer: Viewer, bookingId: number) {
  const r = await load(db, viewer, bookingId);
  return r ? { bond: r.bond, role: r.role, ...bondFacts(r.bond) } : null;
}

export const bondPaidSchema = z.object({
  bookingId: z.coerce.number().int().positive(),
  paidOn: date,
  paidTo: z.enum(["authority", "host"], { error: "Say who the bond was paid to." }),
  lodgementRef: z.string().trim().max(40).optional().transform((v) => v || null),
});

/**
 * The student or host records the payment. Paid straight to the bond authority: it is
 * lodged, with the authority's reference. Paid to the host: the host must lodge it (or,
 * where the host holds it, it is held).
 */
export async function recordBondPaid(db: Database, viewer: Viewer, input: z.infer<typeof bondPaidSchema>, now = new Date()) {
  const r = await load(db, viewer, input.bookingId);
  if (!r || r.role === "staff") throw new BondError("That booking isn't yours.");
  if (r.bond.status !== "awaiting_payment") throw new BondError("This bond's payment is already recorded.");
  if (input.paidOn > sydneyToday(now)) throw new BondError("The payment date can't be in the future.");
  const { rule, heldBy } = bondFacts(r.bond);
  let set: Partial<Bond>;
  if (input.paidTo === "authority") {
    if (heldBy !== "authority") throw new BondError(`Here the ${r.bond.kind === "tenancy" ? "landlord" : "provider"} holds the money, so it is paid to them.`);
    if (!input.lodgementRef || input.lodgementRef.length < 3) throw new BondError(`Enter the bond number from ${rule.authority}.`);
    set = { status: "lodged", paidOn: input.paidOn, lodgedOn: input.paidOn, lodgementRef: input.lodgementRef };
  } else {
    set = heldBy === "authority" ? { status: "paid_to_host", paidOn: input.paidOn, lodgeBy: lodgeBy(input.paidOn, rule) } : { status: "held_by_host", paidOn: input.paidOn };
  }
  await db.transaction(async (tx) => {
    await tx.update(bookingBonds).set({ ...set, updatedAt: now }).where(and(eq(bookingBonds.bookingId, input.bookingId), eq(bookingBonds.status, "awaiting_payment")));
    await tx.insert(auditLog).values({ actorUserId: viewer.id, action: "bond.paid", entityType: "booking", entityId: String(input.bookingId), details: { to: input.paidTo, status: set.status } });
  });
}

export const bondLodgedSchema = z.object({
  bookingId: z.coerce.number().int().positive(),
  lodgedOn: date,
  lodgementRef: z.string().trim().min(3, "Enter the bond number the bond authority gave you.").max(40),
});

/** The host records lodging a bond that was paid to them. */
export async function recordBondLodged(db: Database, viewer: Viewer, input: z.infer<typeof bondLodgedSchema>, now = new Date()) {
  const r = await load(db, viewer, input.bookingId);
  if (!r || r.role !== "host") throw new BondError("Only the host can record lodging the bond.");
  if (r.bond.status !== "paid_to_host") throw new BondError("This bond isn't waiting to be lodged.");
  if (input.lodgedOn > sydneyToday(now) || (r.bond.paidOn && input.lodgedOn < r.bond.paidOn)) throw new BondError("Choose the date you lodged it (on or after it was paid, not in the future).");
  await db.transaction(async (tx) => {
    await tx.update(bookingBonds).set({ status: "lodged", lodgedOn: input.lodgedOn, lodgementRef: input.lodgementRef, updatedAt: now }).where(eq(bookingBonds.bookingId, input.bookingId));
    await tx.insert(auditLog).values({ actorUserId: viewer.id, action: "bond.lodged", entityType: "booking", entityId: String(input.bookingId), details: { late: !!r.bond.lodgeBy && input.lodgedOn > r.bond.lodgeBy } });
  });
}

export const bondReleasedSchema = z.object({
  bookingId: z.coerce.number().int().positive(),
  releasedOn: date,
  toStudentDollars: z.coerce.number({ error: "Enter the amount back to the student." }).min(0).max(100_000),
  note: z.string().trim().max(500).optional().transform((v) => v || null),
});

/** Record how the bond was paid back. The host or staff record it; the student sees it. */
export async function recordBondReleased(db: Database, viewer: Viewer, input: z.infer<typeof bondReleasedSchema>, now = new Date()) {
  const r = await load(db, viewer, input.bookingId);
  if (!r || r.role === "student") throw new BondError("The host or the StudyNest team records how the bond was paid back.");
  if (r.bond.status !== "lodged" && r.bond.status !== "held_by_host") throw new BondError("Record the bond as lodged or held first.");
  const toStudent = Math.round(input.toStudentDollars * 100);
  if (toStudent > r.bond.amountCents) throw new BondError("The student can't get back more than the bond.");
  if (toStudent < r.bond.amountCents && !input.note) throw new BondError("Say briefly why part of the bond was kept (agreed, or ordered by a tribunal).");
  if (input.releasedOn > sydneyToday(now)) throw new BondError("The date can't be in the future.");
  await db.transaction(async (tx) => {
    await tx
      .update(bookingBonds)
      .set({ status: "released", releasedOn: input.releasedOn, toStudentCents: toStudent, toHostCents: r.bond.amountCents - toStudent, releaseNote: input.note, updatedAt: now })
      .where(eq(bookingBonds.bookingId, input.bookingId));
    await tx.insert(auditLog).values({ actorUserId: viewer.id, action: "bond.released", entityType: "booking", entityId: String(input.bookingId), details: { toStudentCents: toStudent } });
  });
}

/** Bonds paid to a host and not lodged by the reminder date, for staff. */
export async function bondsNeedingAttention(db: Database, now = new Date()) {
  return db
    .select({ bond: bookingBonds, title: listings.title })
    .from(bookingBonds)
    .innerJoin(bookings, eq(bookings.id, bookingBonds.bookingId))
    .innerJoin(listings, eq(listings.id, bookings.listingId))
    .where(and(inArray(bookingBonds.status, ["paid_to_host"]), lt(bookingBonds.lodgeBy, sydneyToday(now))))
    .orderBy(asc(bookingBonds.lodgeBy));
}
