// Cancellations and refunds (D-072). Policy approved by Hayden on 12 Dec 2026, still to
// be reviewed by a lawyer. Every window and amount is a versioned platform setting.
//
// Student cancels before move-in: full refund in the cooling-off period, otherwise the
// host keeps a capped amount that grows as move-in gets closer. Host cancels: full
// refund, and the host's rooms pause for a staff check. Staff can refund any amount up
// to what was paid, with a second staff member approving large refunds. StudyNest's fee
// is refunded in proportion, so we only keep a fee on rent the host keeps.
//
// Card refunds are made on the host's own Stripe account (refund_application_fee).
// Bank transfer and Centrepay refunds are paid by the host, who marks them paid here.
// TEST MODE ONLY, like every payment until the licence question is answered.
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { auditLog, bookingRefunds, platformSettings, bookings, feeInvoices, hostPayoutAccounts, ledgerEntries, listings, rentCharges } from "@/db/schema";
import type { Cents } from "@/lib/money";
import type { Role } from "@/modules/auth/roles";
import { hasPermission } from "@/modules/security/permissions";
import { getPlatformSetting } from "@/modules/listings/listings";
import { sydneyToday } from "@/modules/ledger/ledger";
import type { StripeCall } from "@/modules/payouts/stripe";
import { bookingRef, type Booking, type RentCharge } from "./bookings";

export class RefundError extends Error {}

export type Refund = typeof bookingRefunds.$inferSelect;
type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Db = Database | Tx;
type Actor = { id: string; roles: readonly Role[] };

export type CancelRules = {
  coolingOffHours: number;
  coolingOffMinDays: number;
  earlyDays: number;
  lateDays: number;
  earlyKeepPercent: number;
  midKeepWeeks: number;
  lateKeepWeeks: number;
};

export async function cancelRules(db: Db, at = new Date()): Promise<CancelRules> {
  const get = (k: Parameters<typeof getPlatformSetting>[1]) => getPlatformSetting(db, k, at);
  const [coolingOffHours, coolingOffMinDays, earlyDays, lateDays, earlyKeepPercent, midKeepWeeks, lateKeepWeeks] = await Promise.all([
    get("cancel_cooling_off_hours"),
    get("cancel_cooling_off_min_days"),
    get("cancel_early_days"),
    get("cancel_late_days"),
    get("cancel_early_keep_percent"),
    get("cancel_mid_keep_weeks"),
    get("cancel_late_keep_weeks"),
  ]);
  return { coolingOffHours, coolingOffMinDays, earlyDays, lateDays, earlyKeepPercent, midKeepWeeks, lateKeepWeeks };
}

export const RULE_LABEL: Record<Refund["rule"], string> = {
  cooling_off: "Cancelled in the cooling-off period",
  early: "Cancelled well before move-in",
  mid: "Cancelled within a few weeks of move-in",
  late: "Cancelled close to move-in",
  host_cancelled: "Host cancelled",
  early_end: "Short stay ended early",
  staff: "Refund by StudyNest",
};

export const REFUND_STATUS_LABEL: Record<Refund["status"], string> = {
  needs_approval: "Waiting for a second approval",
  processing: "Being refunded",
  awaiting_host: "Host to pay back",
  done: "Refunded",
  failed: "Refund failed",
  declined: "Not approved",
};

const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

export type CancelQuote = { rule: Extract<Refund["rule"], "cooling_off" | "early" | "mid" | "late">; paidCents: Cents; keepCents: Cents; refundCents: Cents; daysToMoveIn: number };

/** What a student gets back for cancelling before move-in. Pure, so it can be shown before confirming. */
export function studentCancelQuote(
  input: { bookedAt: Date; startsOn: string; weeklyRentCents: Cents; paidCents: Cents },
  rules: CancelRules,
  now: Date,
): CancelQuote {
  const daysToMoveIn = daysBetween(sydneyToday(now), input.startsOn);
  const hours = (now.getTime() - input.bookedAt.getTime()) / 3_600_000;
  let rule: CancelQuote["rule"];
  let keep: number;
  if (hours <= rules.coolingOffHours && daysToMoveIn >= rules.coolingOffMinDays) {
    rule = "cooling_off";
    keep = 0;
  } else if (daysToMoveIn >= rules.earlyDays) {
    rule = "early";
    keep = Math.min(Math.round((input.paidCents * rules.earlyKeepPercent) / 100), input.weeklyRentCents);
  } else if (daysToMoveIn >= rules.lateDays) {
    rule = "mid";
    keep = input.weeklyRentCents * rules.midKeepWeeks;
  } else {
    rule = "late";
    keep = input.weeklyRentCents * rules.lateKeepWeeks;
  }
  const keepCents = Math.max(0, Math.min(keep, input.paidCents));
  return { rule, paidCents: input.paidCents, keepCents, refundCents: input.paidCents - keepCents, daysToMoveIn };
}

/** The plain-English rule shown before a student confirms. */
export function describeQuote(q: CancelQuote, rules: CancelRules): string {
  switch (q.rule) {
    case "cooling_off":
      return `You're within ${rules.coolingOffHours} hours of booking and move-in is at least ${rules.coolingOffMinDays} days away, so you get everything back.`;
    case "early":
      return `Move-in is ${rules.earlyDays} days or more away, so the host keeps ${rules.earlyKeepPercent}% of what you paid, up to one week's rent.`;
    case "mid":
      return `Move-in is ${rules.lateDays} to ${rules.earlyDays - 1} days away, so the host keeps ${rules.midKeepWeeks === 1 ? "one week's" : `${rules.midKeepWeeks} weeks'`} rent.`;
    case "late":
      return `Move-in is less than ${rules.lateDays} days away, so the host keeps ${rules.lateKeepWeeks === 1 ? "one week's" : `${rules.lateKeepWeeks} weeks'`} rent.`;
  }
}

type Paid = Pick<RentCharge, "id" | "seq" | "amountCents" | "feeCents"> & { refundedCents: Cents };

/**
 * Splits a refund across paid amounts, newest first (the host keeps the earliest
 * money), with StudyNest's fee refunded in proportion on each.
 */
export function allocate(paid: Paid[], refundCents: Cents): { chargeId: number; amountCents: Cents; feeCents: Cents }[] {
  let left = refundCents;
  const out: { chargeId: number; amountCents: Cents; feeCents: Cents }[] = [];
  for (const c of [...paid].sort((a, b) => b.seq - a.seq)) {
    if (left <= 0) break;
    const room = c.amountCents - c.refundedCents;
    if (room <= 0) continue;
    const take = Math.min(room, left);
    const fee = Math.floor(((c.feeCents ?? 0) * take) / c.amountCents);
    out.push({ chargeId: c.id, amountCents: take, feeCents: Math.min(fee, take) });
    left -= take;
  }
  if (left > 0) throw new RefundError("That's more than was paid.");
  return out;
}

async function paidCharges(db: Db, bookingId: number): Promise<Paid[]> {
  const charges = await db.select().from(rentCharges).where(and(eq(rentCharges.bookingId, bookingId), eq(rentCharges.status, "paid"))).orderBy(asc(rentCharges.seq));
  if (charges.length === 0) return [];
  const refunded = await db
    .select({ chargeId: bookingRefunds.chargeId, cents: sql<number>`coalesce(sum(${bookingRefunds.amountCents}), 0)::int` })
    .from(bookingRefunds)
    .where(and(inArray(bookingRefunds.chargeId, charges.map((c) => c.id)), ne(bookingRefunds.status, "declined"), ne(bookingRefunds.status, "failed")))
    .groupBy(bookingRefunds.chargeId);
  const by = new Map(refunded.map((r) => [r.chargeId, Number(r.cents)]));
  return charges.map((c) => ({ id: c.id, seq: c.seq, amountCents: c.amountCents, feeCents: c.feeCents, refundedCents: by.get(c.id) ?? 0 }));
}

const outstanding = (paid: Paid[]) => paid.reduce((s, c) => s + c.amountCents - c.refundedCents, 0);

/** For the booking page: what a student would get back if they cancelled now. */
export async function quoteForStudent(db: Database, b: Booking, now = new Date()) {
  if (b.status !== "confirmed" || sydneyToday(now) >= b.startsOn) return null;
  const rules = await cancelRules(db, now);
  const paid = await paidCharges(db, b.id);
  const q = studentCancelQuote({ bookedAt: b.createdAt, startsOn: b.startsOn, weeklyRentCents: b.weeklyRentCents, paidCents: outstanding(paid) }, rules, now);
  return { ...q, explain: describeQuote(q, rules), offline: b.paymentMethod !== "card" };
}

/** Writes refund rows (in a transaction) for the caller to process afterwards. */
async function createRefunds(
  tx: Tx,
  b: Booking,
  parts: { chargeId: number; amountCents: Cents; feeCents: Cents }[],
  meta: { rule: Refund["rule"]; reason: string; by: string; status?: Refund["status"] },
  now: Date,
) {
  if (parts.length === 0) return [];
  const status = meta.status ?? (b.paymentMethod === "card" ? "processing" : "awaiting_host");
  return tx
    .insert(bookingRefunds)
    .values(parts.map((p) => ({ bookingId: b.id, chargeId: p.chargeId, amountCents: p.amountCents, feeCents: p.feeCents, rule: meta.rule, reason: meta.reason, status, requestedBy: meta.by, createdAt: now })))
    .returning();
}

async function lockBooking(tx: Tx, bookingId: number) {
  const [b] = await tx.select().from(bookings).where(eq(bookings.id, bookingId)).for("update");
  if (!b) throw new RefundError("That booking isn't there.");
  return b;
}

async function cancelBooking(tx: Tx, b: Booking, by: string, reason: string | null, now: Date) {
  await tx.update(rentCharges).set({ status: "cancelled" }).where(and(eq(rentCharges.bookingId, b.id), eq(rentCharges.status, "due")));
  await tx.update(bookings).set({ status: "cancelled", cancelledBy: by, cancelReason: reason, updatedAt: now }).where(eq(bookings.id, b.id));
}

// ---- Student cancels ----

export async function studentCancel(db: Database, studentId: string, bookingId: number, now = new Date()) {
  const rules = await cancelRules(db, now);
  return db.transaction(async (tx) => {
    const b = await lockBooking(tx, bookingId);
    if (b.studentId !== studentId) throw new RefundError("That booking isn't there.");
    if (b.status !== "confirmed") throw new RefundError("Only a confirmed booking can be cancelled here.");
    if (sydneyToday(now) >= b.startsOn) throw new RefundError("Your stay has started. Give notice instead.");
    const paid = await paidCharges(tx, b.id);
    const q = studentCancelQuote({ bookedAt: b.createdAt, startsOn: b.startsOn, weeklyRentCents: b.weeklyRentCents, paidCents: outstanding(paid) }, rules, now);
    const refunds = await createRefunds(tx, b, allocate(paid, q.refundCents), { rule: q.rule, reason: RULE_LABEL[q.rule], by: studentId }, now);
    await cancelBooking(tx, b, studentId, null, now);
    await tx.insert(auditLog).values({ actorUserId: studentId, action: "booking.cancelled_by_student", entityType: "booking", entityId: String(b.id), details: { rule: q.rule, refundCents: q.refundCents, keepCents: q.keepCents } });
    return { booking: b, quote: q, refunds };
  });
}

// ---- Host cancels ----

export const hostCancelSchema = z.object({
  bookingId: z.coerce.number().int().positive(),
  reason: z.string().trim().min(10, "Tell the student why, in a sentence or two.").max(500, "Keep the reason under 500 characters."),
});

/** Full refund. The host's live rooms pause until staff have looked at what happened. */
export async function hostCancel(db: Database, hostId: string, input: z.infer<typeof hostCancelSchema>, now = new Date()) {
  return db.transaction(async (tx) => {
    const b = await lockBooking(tx, input.bookingId);
    if (b.hostId !== hostId) throw new RefundError("That booking isn't there.");
    if (b.status !== "confirmed") throw new RefundError("Only a confirmed booking can be cancelled here.");
    if (sydneyToday(now) >= b.startsOn) throw new RefundError("The stay has started. Give notice instead.");
    const paid = await paidCharges(tx, b.id);
    const refunds = await createRefunds(tx, b, allocate(paid, outstanding(paid)), { rule: "host_cancelled", reason: input.reason, by: hostId }, now);
    await cancelBooking(tx, b, hostId, input.reason, now);
    const paused = await tx
      .update(listings)
      .set({ status: "paused", updatedAt: now })
      .where(and(eq(listings.hostId, hostId), eq(listings.status, "approved")))
      .returning({ id: listings.id });
    const yearAgo = new Date(now.getTime() - 365 * 86_400_000);
    const [{ n }] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(auditLog)
      .where(and(eq(auditLog.actorUserId, hostId), eq(auditLog.action, "booking.cancelled_by_host"), sql`${auditLog.occurredAt} >= ${yearAgo.toISOString()}`));
    await tx.insert(auditLog).values({ actorUserId: hostId, action: "booking.cancelled_by_host", entityType: "booking", entityId: String(b.id), details: { paused: paused.map((p) => p.id), earlierThisYear: Number(n) } });
    return { booking: b, refunds, pausedRooms: paused.length, earlierThisYear: Number(n) };
  });
}

// ---- Short stays ended early ----

/**
 * After notice on a short stay paid up front, every full week after the new end
 * date is refunded. Called by giveNotice's caller once the new end is saved.
 */
export async function refundAfterEarlyEnd(db: Database, actorId: string, bookingId: number, now = new Date()) {
  return db.transaction(async (tx) => {
    const b = await lockBooking(tx, bookingId);
    if (b.plan !== "upfront" || !b.originalEndsOn) return [];
    const weeksBack = Math.floor(daysBetween(b.endsOn, b.originalEndsOn) / 7);
    if (weeksBack <= 0) return [];
    const already = await tx.select({ id: bookingRefunds.id }).from(bookingRefunds).where(and(eq(bookingRefunds.bookingId, b.id), eq(bookingRefunds.rule, "early_end")));
    if (already.length) return [];
    const paid = await paidCharges(tx, b.id);
    const amount = Math.min(weeksBack * b.weeklyRentCents, outstanding(paid));
    if (amount <= 0) return [];
    return createRefunds(tx, b, allocate(paid, amount), { rule: "early_end", reason: `${weeksBack} unused week${weeksBack === 1 ? "" : "s"} after the stay ended early`, by: actorId }, now);
  });
}

// ---- Staff refunds ----

export const staffRefundSchema = z.object({
  bookingId: z.coerce.number().int().positive(),
  amount: z.coerce.number({ error: "Enter an amount." }).positive("Enter an amount.").max(100_000).transform((d) => Math.round(d * 100)),
  reason: z.string().trim().min(10, "Give a reason (at least 10 characters).").max(500),
});

async function requireMoneyStaff(db: Db, staff: Actor) {
  if (!(await hasPermission(db, staff, "money"))) throw new RefundError("Only team members with the Finance job can refund.");
}

export async function staffRefund(db: Database, staff: Actor, input: z.infer<typeof staffRefundSchema>, now = new Date()) {
  await requireMoneyStaff(db, staff);
  const limit = (await getPlatformSetting(db, "refund_second_approval_dollars", now)) * 100;
  return db.transaction(async (tx) => {
    const b = await lockBooking(tx, input.bookingId);
    const paid = await paidCharges(tx, b.id);
    if (input.amount > outstanding(paid)) throw new RefundError(`At most ${(outstanding(paid) / 100).toFixed(2)} dollars can be refunded on this booking.`);
    const needsSecond = input.amount > limit;
    const refunds = await createRefunds(tx, b, allocate(paid, input.amount), { rule: "staff", reason: input.reason, by: staff.id, status: needsSecond ? "needs_approval" : undefined }, now);
    await tx.insert(auditLog).values({ actorUserId: staff.id, action: "booking.refund_requested", entityType: "booking", entityId: String(b.id), details: { amountCents: input.amount, needsSecond } });
    return { booking: b, refunds, needsSecond };
  });
}

/** A second team member approves (or declines) a large staff refund. */
export async function answerRefund(db: Database, staff: Actor, refundId: number, approve: boolean) {
  await requireMoneyStaff(db, staff);
  return db.transaction(async (tx) => {
    const [r] = await tx.select().from(bookingRefunds).where(eq(bookingRefunds.id, refundId)).for("update");
    if (!r || r.status !== "needs_approval") throw new RefundError("That refund isn't waiting for approval.");
    if (r.requestedBy === staff.id) throw new RefundError("Another team member has to approve a refund you asked for.");
    // Every part of the same request moves together.
    const group = await tx
      .select()
      .from(bookingRefunds)
      .where(and(eq(bookingRefunds.bookingId, r.bookingId), eq(bookingRefunds.status, "needs_approval"), eq(bookingRefunds.createdAt, r.createdAt)));
    const [b] = await tx.select().from(bookings).where(eq(bookings.id, r.bookingId));
    const status: Refund["status"] = !approve ? "declined" : b!.paymentMethod === "card" ? "processing" : "awaiting_host";
    const rows = await tx
      .update(bookingRefunds)
      .set({ status, approvedBy: staff.id })
      .where(inArray(bookingRefunds.id, group.map((g) => g.id)))
      .returning();
    await tx.insert(auditLog).values({ actorUserId: staff.id, action: approve ? "booking.refund_approved" : "booking.refund_declined", entityType: "booking", entityId: String(r.bookingId), details: { refunds: rows.map((x) => x.id) } });
    return { booking: b!, refunds: rows };
  });
}

// ---- Paying refunds ----

export type Refunder = {
  refund(accountId: string, input: { paymentIntentId: string; amountCents: Cents; idempotencyKey: string; bookingRef: string }): Promise<{ id: string; status: string }>;
};

export function stripeRefunder(call: StripeCall): Refunder {
  return {
    async refund(accountId, input) {
      const r = await call<{ id: string; status: string }>(
        "POST",
        "/v1/refunds",
        {
          payment_intent: input.paymentIntentId,
          amount: String(input.amountCents),
          // Hands back StudyNest's fee in proportion to the amount refunded.
          refund_application_fee: "true",
          reason: "requested_by_customer",
          "metadata[booking]": input.bookingRef,
        },
        input.idempotencyKey,
        accountId,
      );
      if (!/^re_[A-Za-z0-9]+$/.test(r.id)) throw new RefundError("Stripe returned an unexpected refund id.");
      return r;
    },
  };
}

async function writeLedger(tx: Tx, r: Refund, b: Booking, c: RentCharge, occurredOn: string, method: string) {
  const source = c.paymentIntentId ?? `offline:charge:${c.id}`;
  const [rent] = await tx.select().from(ledgerEntries).where(eq(ledgerEntries.stripeObjectId, source));
  const [fee] = await tx.select().from(ledgerEntries).where(eq(ledgerEntries.stripeObjectId, `${source}:fee`));
  if (!rent) throw new RefundError("The original payment isn't in the ledger.");
  const label = `${bookingRef(b.id)}: ${RULE_LABEL[r.rule].toLowerCase()}`;
  await tx.insert(ledgerEntries).values({
    hostId: b.hostId,
    kind: "rent_refunded",
    amountCents: r.amountCents,
    gstCents: 0,
    description: `Rent refunded to student (${label})`.slice(0, 200),
    occurredOn,
    paymentMethod: method,
    bookingRef: bookingRef(b.id),
    stripeObjectId: `refund:${r.id}`,
    refundsEntryId: rent.id,
  });
  if (r.feeCents > 0 && fee) {
    // GST on the refunded fee in the same share as on the original fee.
    const gst = fee.amountCents > 0 ? Math.round((fee.gstCents * r.feeCents) / fee.amountCents) : 0;
    await tx.insert(ledgerEntries).values({
      hostId: b.hostId,
      kind: "management_fee_refunded",
      amountCents: r.feeCents,
      gstCents: Math.min(gst, r.feeCents),
      description: `StudyNest fee refunded (${label})`.slice(0, 200),
      occurredOn,
      paymentMethod: method,
      bookingRef: bookingRef(b.id),
      stripeObjectId: `refund:${r.id}:fee`,
      refundsEntryId: fee.id,
    });
  }
}

/**
 * Sends every card refund that is ready to Stripe. Safe to call again: Stripe sees the
 * same idempotency key for the same row, and a row is only marked done once.
 */
export async function processRefunds(db: Database, refunder: Refunder, bookingId: number, now = new Date()) {
  const ready = await db
    .select({ r: bookingRefunds, c: rentCharges, b: bookings })
    .from(bookingRefunds)
    .innerJoin(rentCharges, eq(rentCharges.id, bookingRefunds.chargeId))
    .innerJoin(bookings, eq(bookings.id, bookingRefunds.bookingId))
    .where(and(eq(bookingRefunds.bookingId, bookingId), eq(bookingRefunds.status, "processing")));
  if (ready.length === 0) return { done: 0, failed: 0 };
  const [acct] = await db.select().from(hostPayoutAccounts).where(eq(hostPayoutAccounts.userId, ready[0]!.b.hostId));
  let done = 0;
  let failed = 0;
  for (const { r, c, b } of ready) {
    try {
      if (!acct) throw new RefundError("The host's Stripe account isn't connected.");
      if (!c.paymentIntentId) throw new RefundError("This payment has no Stripe record.");
      const out = await refunder.refund(acct.stripeAccountId, { paymentIntentId: c.paymentIntentId, amountCents: r.amountCents, idempotencyKey: `studynest-refund-${r.id}`, bookingRef: bookingRef(b.id) });
      if (out.status === "failed" || out.status === "canceled") throw new RefundError(`Stripe says the refund ${out.status}.`);
      await db.transaction(async (tx) => {
        const [row] = await tx.select().from(bookingRefunds).where(eq(bookingRefunds.id, r.id)).for("update");
        if (row!.status !== "processing") return;
        await tx.update(bookingRefunds).set({ status: "done", doneAt: now, stripeRefundId: out.id, failure: null }).where(eq(bookingRefunds.id, r.id));
        await writeLedger(tx, row!, b, c, sydneyToday(now), "Card refund (Stripe)");
      });
      done++;
    } catch (e) {
      failed++;
      const message = e instanceof Error ? e.message.slice(0, 300) : "Unknown error";
      await db.update(bookingRefunds).set({ status: "failed", failure: message }).where(and(eq(bookingRefunds.id, r.id), eq(bookingRefunds.status, "processing")));
      await db.insert(auditLog).values({ actorUserId: null, action: "booking.refund_failed", entityType: "booking", entityId: String(b.id), details: { refundId: r.id, message } });
    }
  }
  return { done, failed };
}

/** Staff send a failed (or stuck) card refund again. */
export async function retryRefund(db: Database, staff: Actor, refundId: number) {
  await requireMoneyStaff(db, staff);
  const [r] = await db.update(bookingRefunds).set({ status: "processing" }).where(and(eq(bookingRefunds.id, refundId), inArray(bookingRefunds.status, ["failed", "processing"]))).returning();
  if (!r) throw new RefundError("That refund isn't waiting for a retry.");
  return r;
}

/**
 * Bank transfer and Centrepay: the host has paid the student back. The fee share is
 * credited: an unpaid fee invoice that the refund covers in full is cancelled; otherwise
 * the credit shows on the host's statement as a fee refund.
 */
export async function hostPaidRefund(db: Database, actor: Actor, refundId: number, paidOn: string, now = new Date()) {
  const today = sydneyToday(now);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn) || paidOn > today) throw new RefundError("Enter the date you paid it back (not in the future).");
  return db.transaction(async (tx) => {
    const [r] = await tx.select().from(bookingRefunds).where(eq(bookingRefunds.id, refundId)).for("update");
    const [b] = r ? await tx.select().from(bookings).where(eq(bookings.id, r.bookingId)) : [];
    const staff = actor.roles.includes("staff") || actor.roles.includes("admin");
    if (!r || !b || (b.hostId !== actor.id && !staff)) throw new RefundError("That refund isn't there.");
    if (r.status !== "awaiting_host") throw new RefundError("That refund isn't waiting on the host.");
    const [c] = await tx.select().from(rentCharges).where(eq(rentCharges.id, r.chargeId));
    await tx.update(bookingRefunds).set({ status: "done", doneAt: now }).where(eq(bookingRefunds.id, r.id));
    const method = b.paymentMethod === "centrepay" ? "Paid back by host (Centrepay booking)" : "Bank transfer from host";
    await writeLedger(tx, r, b, c!, paidOn, method);
    if (r.amountCents === c!.amountCents) {
      await tx.update(feeInvoices).set({ status: "cancelled" }).where(and(eq(feeInvoices.chargeId, c!.id), eq(feeInvoices.status, "unpaid")));
    }
    await tx.insert(auditLog).values({ actorUserId: actor.id, action: "booking.refund_paid_by_host", entityType: "booking", entityId: String(b.id), details: { refundId: r.id, paidOn } });
    return { booking: b, refund: r };
  });
}

export async function refundsForBooking(db: Db, bookingId: number) {
  return db.select().from(bookingRefunds).where(eq(bookingRefunds.bookingId, bookingId)).orderBy(desc(bookingRefunds.createdAt), asc(bookingRefunds.id));
}

/** Refunds staff need to act on: waiting for a second approval, failed, or not yet sent. */
export async function refundsNeedingStaff(db: Db) {
  return db
    .select({ r: bookingRefunds, hostId: bookings.hostId })
    .from(bookingRefunds)
    .innerJoin(bookings, eq(bookings.id, bookingRefunds.bookingId))
    .where(inArray(bookingRefunds.status, ["needs_approval", "failed", "processing"]))
    .orderBy(asc(bookingRefunds.createdAt));
}


// ---- Changing the policy settings (Fees and rates) ----

export const POLICY_SETTINGS = {
  cancel_cooling_off_hours: { label: "Cooling-off period (hours after booking)", min: 0, max: 168 },
  cancel_cooling_off_min_days: { label: "Cooling-off needs move-in at least (days away)", min: 0, max: 90 },
  cancel_early_days: { label: "Early cancellation (days or more before move-in)", min: 1, max: 180 },
  cancel_late_days: { label: "Late cancellation (under this many days)", min: 0, max: 60 },
  cancel_early_keep_percent: { label: "Early: host keeps up to (percent, capped at one week)", min: 0, max: 100 },
  cancel_mid_keep_weeks: { label: "Between early and late: host keeps (weeks of rent)", min: 0, max: 8 },
  cancel_late_keep_weeks: { label: "Late or no-show: host keeps (weeks of rent)", min: 0, max: 8 },
  refund_second_approval_dollars: { label: "Staff refunds above this need a second approval (dollars)", min: 0, max: 1000 },
} as const;
export type PolicySetting = keyof typeof POLICY_SETTINGS;

export const policySettingSchema = z
  .object({
    key: z.enum(Object.keys(POLICY_SETTINGS) as [PolicySetting, ...PolicySetting[]]),
    value: z.coerce.number({ error: "Enter a whole number." }).int("Enter a whole number."),
    reason: z.string().trim().min(5, "Give a reason (at least 5 characters).").max(500),
  })
  .refine((v) => v.value >= POLICY_SETTINGS[v.key].min && v.value <= POLICY_SETTINGS[v.key].max, { message: "That number is outside the allowed range." });

export async function policySettings(db: Db, at = new Date()) {
  return Promise.all((Object.keys(POLICY_SETTINGS) as PolicySetting[]).map(async (key) => ({ key, ...POLICY_SETTINGS[key], value: await getPlatformSetting(db, key, at) })));
}

export async function changePolicySetting(db: Database, input: z.infer<typeof policySettingSchema> & { actorId: string }, now = new Date()) {
  const rules = await cancelRules(db, now);
  const next = { ...rules, ...(input.key === "cancel_early_days" ? { earlyDays: input.value } : input.key === "cancel_late_days" ? { lateDays: input.value } : {}) };
  if (next.lateDays >= next.earlyDays) throw new RefundError("The late window must be shorter than the early window.");
  await db.transaction(async (tx) => {
    const [row] = await tx.insert(platformSettings).values({ key: input.key, value: input.value, effectiveFrom: now, reason: input.reason, createdBy: input.actorId }).returning({ id: platformSettings.id });
    await tx.insert(auditLog).values({ actorUserId: input.actorId, action: "setting.changed", entityType: "platform_setting", entityId: String(row!.id), details: { key: input.key, value: input.value } });
  });
}
