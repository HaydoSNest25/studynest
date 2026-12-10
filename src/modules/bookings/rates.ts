// Lowering rent or StudyNest's fee during a booking (D-024). Only decreases, and only
// when both sides agree: host and student for rent, StudyNest staff and the host for
// the fee. A change applies to amounts not yet paid, from the start of a rent week.
import { and, asc, desc, eq, gte } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { auditLog, bookings, rateChanges, rentCharges } from "@/db/schema";
import { parseAudToCents } from "@/lib/money";
import type { Role } from "@/modules/auth/roles";
import { BookingError, feeBpsFor } from "./bookings";

type Actor = { id: string; roles: readonly Role[] };
const isStaff = (roles: readonly Role[]) => roles.includes("staff") || roles.includes("admin");

export const rentChangeSchema = z.object({
  bookingId: z.coerce.number().int().positive(),
  rent: z.string().transform((v, ctx) => {
    const cents = parseAudToCents(v);
    if (cents === null || cents <= 0) {
      ctx.addIssue({ code: "custom", message: "Enter the new weekly rent in dollars, like 220." });
      return z.NEVER;
    }
    return cents;
  }),
  reason: z.string().trim().min(5, "Say briefly why.").max(500),
});

export const feeChangeSchema = z.object({
  bookingId: z.coerce.number().int().positive(),
  percent: z.string().transform((v, ctx) => {
    const m = /^(\d{1,2})(?:\.(\d{1,2}))?$/.exec(v.trim().replace(/%$/, ""));
    if (!m) {
      ctx.addIssue({ code: "custom", message: "Enter the new fee as a percentage, like 10 or 11.5." });
      return z.NEVER;
    }
    return Number(m[1]) * 100 + Number((m[2] ?? "0").padEnd(2, "0"));
  }),
  reason: z.string().trim().min(5, "Say briefly why.").max(500),
});

async function load(db: Database, bookingId: number) {
  const [b] = await db.select().from(bookings).where(eq(bookings.id, bookingId));
  if (!b) throw new BookingError("That booking isn't there.");
  if (b.status === "cancelled" || b.status === "completed") throw new BookingError("This booking is closed.");
  const [next] = await db.select().from(rentCharges).where(and(eq(rentCharges.bookingId, b.id), eq(rentCharges.status, "due"))).orderBy(asc(rentCharges.seq)).limit(1);
  if (!next) throw new BookingError("There's no rent left to pay on this booking, so there's nothing to lower.");
  return { b, next };
}

/** Host or student proposes lower rent, from the next unpaid amount. */
export async function proposeRent(db: Database, actor: Actor, input: z.infer<typeof rentChangeSchema>, now = new Date()) {
  const { b, next } = await load(db, input.bookingId);
  const role = b.hostId === actor.id ? "host" : b.studentId === actor.id ? "student" : null;
  if (!role) throw new BookingError("That booking isn't there.");
  if (input.rent >= b.weeklyRentCents) throw new BookingError("Rent can only be lowered during a stay, never raised.");
  try {
    const [r] = await db
      .insert(rateChanges)
      .values({ bookingId: b.id, kind: "rent", proposedBy: actor.id, proposerRole: role, fromValue: b.weeklyRentCents, toValue: input.rent, effectiveFrom: next.periodFrom, reason: input.reason, createdAt: now })
      .returning();
    return { change: r!, otherId: role === "host" ? b.studentId : b.hostId };
  } catch {
    throw new BookingError("There's already a rent change waiting for an answer.");
  }
}

/** Staff offer a lower StudyNest fee on a booking; the host accepts. */
export async function proposeFee(db: Database, staff: Actor, input: z.infer<typeof feeChangeSchema>, now = new Date()) {
  if (!isStaff(staff.roles)) throw new BookingError("Only the team can offer a lower fee.");
  const { b, next } = await load(db, input.bookingId);
  if (b.hostId === staff.id) throw new BookingError("Someone else must change the fee on your own booking.");
  const current = await feeBpsFor(db, b, now);
  if (input.percent >= current) throw new BookingError(`The fee can only be lowered (it's ${current / 100}% now).`);
  try {
    const [r] = await db
      .insert(rateChanges)
      .values({ bookingId: b.id, kind: "fee", proposedBy: staff.id, proposerRole: "staff", fromValue: current, toValue: input.percent, effectiveFrom: next.periodFrom, reason: input.reason, createdAt: now })
      .returning();
    return { change: r!, otherId: b.hostId };
  } catch {
    throw new BookingError("There's already a fee change waiting for the host.");
  }
}

/** Who may answer a proposal: the other person for rent, the host for a fee. */
function answerer(kind: "rent" | "fee", proposerRole: string, b: { hostId: string; studentId: string }) {
  if (kind === "fee") return b.hostId;
  return proposerRole === "host" ? b.studentId : b.hostId;
}

export async function answerChange(db: Database, actor: Actor, changeId: number, accept: boolean, now = new Date()) {
  return db.transaction(async (tx) => {
    const [c] = await tx.select().from(rateChanges).where(eq(rateChanges.id, changeId)).for("update");
    const [b] = c ? await tx.select().from(bookings).where(eq(bookings.id, c.bookingId)).for("update") : [];
    if (!c || !b || c.status !== "proposed") throw new BookingError("That change isn't waiting for an answer.");
    if (answerer(c.kind, c.proposerRole, b) !== actor.id) throw new BookingError("Only the other side can answer this.");
    await tx.update(rateChanges).set({ status: accept ? "accepted" : "declined", decidedBy: actor.id, decidedAt: now }).where(eq(rateChanges.id, c.id));
    if (accept) {
      if (c.kind === "rent") {
        if (c.toValue >= b.weeklyRentCents) throw new BookingError("Rent can only be lowered.");
        const due = await tx.select().from(rentCharges).where(and(eq(rentCharges.bookingId, b.id), eq(rentCharges.status, "due"), gte(rentCharges.periodFrom, c.effectiveFrom)));
        for (const ch of due) await tx.update(rentCharges).set({ amountCents: c.toValue * ch.weeks, checkoutSessionId: null }).where(eq(rentCharges.id, ch.id));
        await tx.update(bookings).set({ weeklyRentCents: c.toValue, updatedAt: now }).where(eq(bookings.id, b.id));
      } else {
        await tx.update(bookings).set({ feeBps: c.toValue, updatedAt: now }).where(eq(bookings.id, b.id));
      }
    }
    await tx.insert(auditLog).values({ actorUserId: actor.id, action: accept ? "rate_change.accepted" : "rate_change.declined", entityType: "rate_change", entityId: String(c.id), details: { kind: c.kind, from: c.fromValue, to: c.toValue } });
    return { change: c, booking: b, proposerId: c.proposedBy };
  });
}

export async function withdrawChange(db: Database, actor: Actor, changeId: number, now = new Date()) {
  const [r] = await db
    .update(rateChanges)
    .set({ status: "withdrawn", decidedBy: actor.id, decidedAt: now })
    .where(and(eq(rateChanges.id, changeId), eq(rateChanges.proposedBy, actor.id), eq(rateChanges.status, "proposed")))
    .returning({ id: rateChanges.id });
  if (!r) throw new BookingError("That change can't be withdrawn.");
}

export async function changesForBooking(db: Database, bookingId: number) {
  return db.select().from(rateChanges).where(eq(rateChanges.bookingId, bookingId)).orderBy(desc(rateChanges.createdAt));
}

export { answerer };
