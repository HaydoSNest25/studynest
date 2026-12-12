// Bookings and rent (milestone 23, D-022).
// A booking is made when the student signs the agreement. Short stays (13 weeks or
// less: NSW short-term rental accommodation, 3 months or less) are paid in one
// payment; longer stays week by week in advance. The first payment is due when the
// booking is made and confirms it. The student, or an organisation paying for them
// (for example a university placement), pays by card through Stripe Checkout on the
// host's own Stripe account. StudyNest's fee comes from the versioned settings at the
// moment of payment. TEST MODE ONLY until a lawyer confirms the licence position.
import { needsShortStayRegistration } from "@/lib/state-rules";
import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { agreementTemplates, auditLog, bookingBonds, bookings, hostPayoutAccounts, listings, rentCharges, users, type agreements } from "@/db/schema";
import { bondRule } from "@/lib/tenancy-rules";
import { applyRate, formatAud, type Cents } from "@/lib/money";
import type { Role } from "@/modules/auth/roles";
import { recordRentPayment, sydneyToday } from "@/modules/ledger/ledger";
import { getCommercialSetting } from "@/modules/settings/commercial-settings";
import type { RentCheckout } from "./checkout";

export class BookingError extends Error {}

export type Booking = typeof bookings.$inferSelect;
export type RentCharge = typeof rentCharges.$inferSelect;
type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Viewer = { id: string; roles: readonly Role[] };

/** NSW short-term rental accommodation is 3 months or less; in whole weeks, 13. */
export const SHORT_STAY_MAX_WEEKS = 13;
export const planFor = (weeks: number) => (weeks <= SHORT_STAY_MAX_WEEKS ? "upfront" : "weekly") as Booking["plan"];

export const PLAN_LABEL: Record<Booking["plan"], string> = {
  upfront: "Paid in full up front (short stay)",
  weekly: "Paid weekly in advance",
};
export const STATUS_LABEL: Record<Booking["status"], string> = {
  awaiting_payment: "Waiting for first payment",
  confirmed: "Confirmed",
  completed: "Completed",
  cancelled: "Cancelled",
};

const isStaff = (roles: readonly Role[]) => roles.includes("staff") || roles.includes("admin");
const addDays = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const shortDate = (iso: string) => new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

/** What the agreement says about paying, for the plan this stay will use. */
export function paymentTerms(weeks: number, weeklyRent: Cents): string {
  return planFor(weeks) === "upfront"
    ? `This is a short stay, so the whole rent of ${formatAud(weeklyRent * weeks)} is paid in one payment when this agreement is signed.`
    : "Rent is paid each week in advance. The first week is paid when this agreement is signed.";
}

/** The amounts owed, in order. The first is due on the day of booking; later weeks on the day their week starts. */
export function schedule(input: { startsOn: string; weeks: number; weeklyRentCents: Cents; bookedOn: string; plan?: Booking["plan"] }) {
  const due = (from: string, seq: number) => (seq === 1 || from < input.bookedOn ? input.bookedOn : from);
  if ((input.plan ?? planFor(input.weeks)) === "upfront") {
    return [{ seq: 1, periodFrom: input.startsOn, periodTo: addDays(input.startsOn, input.weeks * 7), weeks: input.weeks, dueOn: input.bookedOn, amountCents: input.weeklyRentCents * input.weeks }];
  }
  return Array.from({ length: input.weeks }, (_, i) => {
    const from = addDays(input.startsOn, i * 7);
    return { seq: i + 1, periodFrom: from, periodTo: addDays(from, 7), weeks: 1, dueOn: due(from, i + 1), amountCents: input.weeklyRentCents };
  });
}

/** Makes the booking and its payment schedule. Runs inside the student's signing. */
export async function createBooking(tx: Tx, ag: typeof agreements.$inferSelect, now: Date) {
  const weeks = Math.round((Date.parse(`${ag.endsOn}T00:00:00Z`) - Date.parse(`${ag.startsOn}T00:00:00Z`)) / (7 * 86_400_000));
  const [t] = await tx.select({ kind: agreementTemplates.kind }).from(agreementTemplates).where(eq(agreementTemplates.id, ag.templateId));
  const kind = t?.kind ?? "lodger";
  // Tenancies and occupancy agreements are always weekly: no more than 2 weeks in advance (D-075).
  const plan = kind === "lodger" ? planFor(weeks) : "weekly";
  const [l] = await tx.select({ straNumber: listings.straNumber, postcode: listings.postcode }).from(listings).where(eq(listings.id, ag.listingId));
  if (plan === "upfront" && !l?.straNumber && needsShortStayRegistration(l?.postcode)) {
    throw new BookingError("This short stay needs the host's short-term rental registration number, which has been removed from the listing. Message the host.");
  }
  const [b] = await tx
    .insert(bookings)
    .values({
      agreementId: ag.id,
      listingId: ag.listingId,
      hostId: ag.hostId,
      studentId: ag.studentId,
      startsOn: ag.startsOn,
      endsOn: ag.endsOn,
      weeks,
      weeklyRentCents: ag.weeklyRentCents,
      plan,
      straNumber: plan === "upfront" ? (l?.straNumber ?? null) : null,
      payToken: randomBytes(24).toString("base64url"),
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  const rows = schedule({ startsOn: ag.startsOn, weeks, weeklyRentCents: ag.weeklyRentCents, bookedOn: sydneyToday(now), plan });
  await tx.insert(rentCharges).values(rows.map((r) => ({ ...r, bookingId: b!.id, createdAt: now })));
  if (ag.bondCents > 0 && kind !== "lodger") {
    await tx.insert(bookingBonds).values({ bookingId: b!.id, kind, state: bondRule(l?.postcode).state, amountCents: ag.bondCents, createdAt: now, updatedAt: now });
  }
  await tx.insert(auditLog).values({ actorUserId: ag.studentId, action: "booking.created", entityType: "booking", entityId: String(b!.id), details: { plan, weeks } });
  return b!;
}

/** StudyNest's fee for a payment on this booking: a lower fee agreed for it, or the setting in force. */
export async function feeBpsFor(db: Database | Tx, b: Pick<Booking, "feeBps">, at: Date) {
  return b.feeBps ?? (await getCommercialSetting(db as Database, "management_fee_bps", at));
}

export const bookingRef = (id: number) => `SN-BK-${String(id).padStart(5, "0")}`;

/** Where each charge stands today: paid, due now, overdue, upcoming or cancelled. */
export function chargeState(c: Pick<RentCharge, "status" | "dueOn">, today: string): "paid" | "cancelled" | "overdue" | "due" | "upcoming" {
  if (c.status !== "due") return c.status;
  if (c.dueOn < today) return "overdue";
  return c.dueOn === today ? "due" : "upcoming";
}

// ---- Reading ----

async function withCharges(db: Database, b: Booking) {
  const charges = await db.select().from(rentCharges).where(eq(rentCharges.bookingId, b.id)).orderBy(asc(rentCharges.seq));
  const [l] = await db.select({ title: listings.title, town: listings.town, suburb: listings.suburb }).from(listings).where(eq(listings.id, b.listingId));
  const [payout] = await db.select({ ready: hostPayoutAccounts.chargesEnabled }).from(hostPayoutAccounts).where(eq(hostPayoutAccounts.userId, b.hostId));
  const paid = charges.filter((c) => c.status === "paid").reduce((n, c) => n + c.amountCents, 0);
  const owing = charges.filter((c) => c.status === "due").reduce((n, c) => n + c.amountCents, 0);
  return { booking: b, charges, title: l?.title ?? "Room", town: l?.town ?? "", suburb: l?.suburb ?? "", hostCanTakePayments: payout?.ready === true, paidCents: paid, owingCents: owing };
}

/** A booking for its host, its student or staff. Null for anyone else. */
export async function getBooking(db: Database, viewer: Viewer, id: number) {
  const [b] = await db.select().from(bookings).where(eq(bookings.id, id));
  if (!b) return null;
  const role = b.studentId === viewer.id ? "student" : b.hostId === viewer.id ? "host" : isStaff(viewer.roles) ? "staff" : null;
  if (!role) return null;
  const [names] = await db
    .select({ student: users.name })
    .from(users)
    .where(eq(users.id, b.studentId));
  return { ...(await withCharges(db, b)), role, studentName: names?.student ?? "" };
}

/** The booking behind a pay link. Shows amounts and the town only. */
export async function getBookingByToken(db: Database, token: string) {
  if (!/^[A-Za-z0-9_-]{32}$/.test(token)) return null;
  const [b] = await db.select().from(bookings).where(eq(bookings.payToken, token));
  return b ? withCharges(db, b) : null;
}

export async function bookingForAgreement(db: Database, agreementId: number) {
  const [b] = await db.select({ id: bookings.id }).from(bookings).where(eq(bookings.agreementId, agreementId));
  return b ?? null;
}

async function list(db: Database, where: ReturnType<typeof eq> | undefined, limit = 100) {
  const rows = await db
    .select({ b: bookings, title: listings.title, town: listings.town, student: users.name, studentAccount: users.accountNumber })
    .from(bookings)
    .innerJoin(listings, eq(listings.id, bookings.listingId))
    .innerJoin(users, eq(users.id, bookings.studentId))
    .where(where)
    .orderBy(desc(bookings.startsOn))
    .limit(limit);
  if (!rows.length) return [];
  const due = await db
    .select({ bookingId: rentCharges.bookingId, dueOn: rentCharges.dueOn, amountCents: rentCharges.amountCents })
    .from(rentCharges)
    .where(and(inArray(rentCharges.bookingId, rows.map((r) => r.b.id)), eq(rentCharges.status, "due")))
    .orderBy(asc(rentCharges.seq));
  return rows.map((r) => {
    const mine = due.filter((d) => d.bookingId === r.b.id);
    return { ...r, nextDue: mine[0] ?? null, owingCents: mine.reduce((n, d) => n + d.amountCents, 0) };
  });
}

export const listBookingsForStudent = (db: Database, studentId: string) => list(db, eq(bookings.studentId, studentId));
export const listBookingsForHost = (db: Database, hostId: string) => list(db, eq(bookings.hostId, hostId));
export const listBookingsForStaff = (db: Database) => list(db, undefined, 200);

// ---- Who pays ----

export const payerSchema = z
  .object({
    bookingId: z.coerce.number().int().positive(),
    payer: z.enum(["student", "organisation"], { error: "Choose who is paying." }),
    payerName: z.string().trim().max(120).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.payer === "organisation" && (v.payerName ?? "").length < 2) ctx.addIssue({ code: "custom", path: ["payerName"], message: "Enter the organisation's name." });
  });

export async function setPayer(db: Database, studentId: string, input: z.infer<typeof payerSchema>, now = new Date()) {
  await db.transaction(async (tx) => {
    const [b] = await tx.select().from(bookings).where(eq(bookings.id, input.bookingId)).for("update");
    if (!b || b.studentId !== studentId) throw new BookingError("That booking isn't there.");
    if (b.status === "cancelled" || b.status === "completed") throw new BookingError("This booking is closed.");
    const payerName = input.payer === "organisation" ? input.payerName!.trim() : null;
    await tx.update(bookings).set({ payer: input.payer, payerName, updatedAt: now }).where(eq(bookings.id, b.id));
    await tx.insert(auditLog).values({ actorUserId: studentId, action: "booking.payer_set", entityType: "booking", entityId: String(b.id), details: { payer: input.payer } });
  });
}

// ---- Paying ----

export type PayAs = { kind: "student"; userId: string } | { kind: "link"; token: string };

/** Opens Stripe Checkout for the next unpaid amount. Returns the address to send the payer to. */
export async function startPayment(db: Database, checkout: RentCheckout, chargeId: number, as: PayAs, baseUrl: string, now = new Date()): Promise<string> {
  const [row] = await db.select({ c: rentCharges, b: bookings }).from(rentCharges).innerJoin(bookings, eq(bookings.id, rentCharges.bookingId)).where(eq(rentCharges.id, chargeId));
  const allowed = row && (as.kind === "student" ? row.b.studentId === as.userId : row.b.payToken === as.token);
  if (!row || !allowed) throw new BookingError("That payment isn't there.");
  const { c, b } = row;
  if (b.status === "cancelled" || b.status === "completed") throw new BookingError("This booking is closed.");
  if (c.status !== "due") throw new BookingError(c.status === "paid" ? "That's already paid. Thank you." : "That payment was cancelled.");
  const [first] = await db.select({ id: rentCharges.id }).from(rentCharges).where(and(eq(rentCharges.bookingId, b.id), eq(rentCharges.status, "due"))).orderBy(asc(rentCharges.seq)).limit(1);
  if (first?.id !== c.id) throw new BookingError("Please pay the earlier amount first.");
  const [acct] = await db.select().from(hostPayoutAccounts).where(eq(hostPayoutAccounts.userId, b.hostId));
  if (!acct?.chargesEnabled) throw new BookingError("The host hasn't finished setting up payments yet. We've kept your booking; try again later or message the host.");
  if (b.paymentMethod !== "card") throw new BookingError("This booking is set to pay by bank transfer or Centrepay. Change the payment method to pay by card.");
  const feeBps = await feeBpsFor(db, b, now);
  const [l] = await db.select({ title: listings.title, town: listings.town }).from(listings).where(eq(listings.id, b.listingId));
  const period = `${shortDate(c.periodFrom)} to ${shortDate(addDays(c.periodTo, -1))}`;
  const back = as.kind === "student" ? `${baseUrl}/bookings/${b.id}` : `${baseUrl}/pay/${b.payToken}`;
  const session = await checkout.create({
    accountId: acct.stripeAccountId,
    chargeId: c.id,
    amountCents: c.amountCents,
    feeCents: applyRate(c.amountCents, feeBps),
    name: `Rent: ${l?.title ?? "Room"}, ${l?.town ?? ""} (${period})`,
    successUrl: `${baseUrl}/pay/return?charge=${c.id}&via=${as.kind}&session={CHECKOUT_SESSION_ID}`,
    cancelUrl: back,
    // Two quick clicks reuse one session; a later try gets a fresh one.
    idempotencyKey: `rent-${c.id}-${Math.floor(now.getTime() / 600_000)}`,
  });
  if (!session.url) throw new BookingError("Stripe didn't return a payment page. Please try again.");
  await db.update(rentCharges).set({ checkoutSessionId: session.id }).where(eq(rentCharges.id, c.id));
  return session.url;
}

/**
 * Asks Stripe whether a payment went through and, if it did, records it once: the
 * charge is paid, the host gets receipts for the rent and StudyNest's fee, and the
 * booking is confirmed. Safe to call any number of times, by anyone: it only trusts Stripe.
 */
export async function confirmPayment(db: Database, checkout: RentCheckout, chargeId: number, sessionId?: string, now = new Date()) {
  const [row] = await db.select({ c: rentCharges, b: bookings }).from(rentCharges).innerJoin(bookings, eq(bookings.id, rentCharges.bookingId)).where(eq(rentCharges.id, chargeId));
  if (!row) throw new BookingError("That payment isn't there.");
  const amountCents = row.c.amountCents;
  if (row.c.status === "paid") return { paid: true as const, booking: row.b, newlyPaid: false, amountCents };
  const id = sessionId ?? row.c.checkoutSessionId;
  if (!id) return { paid: false as const, booking: row.b, newlyPaid: false, amountCents };
  const [acct] = await db.select().from(hostPayoutAccounts).where(eq(hostPayoutAccounts.userId, row.b.hostId));
  if (!acct) throw new BookingError("The host's payment account isn't set up.");
  const s = await checkout.retrieve(acct.stripeAccountId, id);
  if (!s.paid) return { paid: false as const, booking: row.b, newlyPaid: false, amountCents };
  if (s.chargeId !== chargeId || s.amountCents !== row.c.amountCents || !s.paymentIntentId || s.feeCents === null) {
    throw new BookingError("That payment doesn't match this booking. Our team has been told.");
  }
  return db.transaction(async (tx) => {
    const [c] = await tx.select().from(rentCharges).where(eq(rentCharges.id, chargeId)).for("update");
    if (c!.status === "paid") return { paid: true as const, booking: row.b, newlyPaid: false, amountCents };
    await tx.update(rentCharges).set({ status: "paid", paidAt: now, paymentIntentId: s.paymentIntentId, feeCents: s.feeCents, checkoutSessionId: s.id, method: "card" }).where(eq(rentCharges.id, chargeId));
    const [l] = await tx.select({ title: listings.title }).from(listings).where(eq(listings.id, row.b.listingId));
    const period = `${shortDate(c!.periodFrom)} to ${shortDate(addDays(c!.periodTo, -1))}`;
    await recordRentPayment(tx, {
      hostId: row.b.hostId,
      rentCents: c!.amountCents,
      feeCents: s.feeCents!,
      occurredOn: sydneyToday(now),
      bookingRef: bookingRef(row.b.id),
      paymentIntentId: s.paymentIntentId!,
      description: `Rent, ${l?.title ?? "room"}, ${period} (${bookingRef(row.b.id)})`,
    });
    let booking = row.b;
    if (row.b.status === "awaiting_payment") {
      [booking] = await tx.update(bookings).set({ status: "confirmed", updatedAt: now }).where(eq(bookings.id, row.b.id)).returning() as [Booking];
    }
    await tx.insert(auditLog).values({ actorUserId: null, action: "booking.payment_received", entityType: "booking", entityId: String(row.b.id), details: { chargeId, amountCents: c!.amountCents, feeCents: s.feeCents } });
    return { paid: true as const, booking, newlyPaid: true, amountCents };
  });
}

/**
 * Safety net (D-063): checks with Stripe every unpaid amount that has a payment page
 * open, in case the payer closed the tab and no webhook arrived. Returns the ones it
 * found paid, so the caller can email the hosts.
 */
export async function sweepOpenCheckouts(db: Database, checkout: RentCheckout, now = new Date(), limit = 50) {
  const open = await db
    .select({ id: rentCharges.id })
    .from(rentCharges)
    .where(and(eq(rentCharges.status, "due"), isNotNull(rentCharges.checkoutSessionId)))
    .orderBy(asc(rentCharges.dueOn))
    .limit(limit);
  const paid: { booking: Booking; amountCents: number }[] = [];
  for (const { id } of open) {
    try {
      const r = await confirmPayment(db, checkout, id, undefined, now);
      if (r.newlyPaid) paid.push({ booking: r.booking, amountCents: r.amountCents });
    } catch (error) {
      console.warn(`Payment sweep skipped charge ${id}: ${error instanceof Error ? error.message : "error"}`);
    }
  }
  return paid;
}
