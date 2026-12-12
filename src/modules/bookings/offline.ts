// Paying rent outside Stripe (D-024): bank transfer or Centrepay, straight to the
// host. Centrepay can't be paid through StudyNest, and NSW requires a fee-free way to
// pay rent for tenancies. The student says when they've paid; the host (or staff)
// confirms the money arrived. Then the host gets a rent receipt and an invoice for
// StudyNest's fee, payable within 14 days. Unconfirmed or late payments show on the
// staff payment watch.
import { and, asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { auditLog, bookings, feeInvoices, hostPaymentDetails, ledgerEntries, listings, rentCharges, users } from "@/db/schema";
import { applyRate } from "@/lib/money";
import type { Role } from "@/modules/auth/roles";
import { recordRentPayment, sydneyToday } from "@/modules/ledger/ledger";
import { BookingError, bookingRef, feeBpsFor, type Booking } from "./bookings";

export const FEE_INVOICE_DAYS = 14;
export const METHOD_LABEL = { card: "Card (through StudyNest)", bank_transfer: "Bank transfer to the host", centrepay: "Centrepay to the host" } as const;

const isStaff = (roles: readonly Role[]) => roles.includes("staff") || roles.includes("admin");
const addDays = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const shortDate = (iso: string) => new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

// ---- The host's details ----

export const paymentDetailsSchema = z
  .object({
    accountName: z.string().trim().max(80).optional().transform((v) => v || null),
    bsb: z.string().trim().optional().transform((v) => (v ? v.replace(/\s/g, "").replace(/^(\d{3})(\d{3})$/, "$1-$2") : null)).refine((v) => v === null || /^\d{3}-\d{3}$/.test(v), "Enter a 6-digit BSB, like 062-000."),
    accountNumber: z.string().trim().optional().transform((v) => (v ? v.replace(/[\s-]/g, "") : null)).refine((v) => v === null || /^\d{5,10}$/.test(v), "Enter the account number (5 to 10 digits)."),
    centrepayReference: z.string().trim().toUpperCase().optional().transform((v) => v || null).refine((v) => v === null || /^[0-9A-Z ]{6,20}$/.test(v), "Enter the reference Services Australia gave you."),
  })
  .superRefine((v, ctx) => {
    const filled = [v.accountName, v.bsb, v.accountNumber].filter(Boolean).length;
    if (filled > 0 && filled < 3) ctx.addIssue({ code: "custom", path: ["accountName"], message: "Fill in the account name, BSB and account number together, or leave all three blank." });
  });

export async function getPaymentDetails(db: Database, hostId: string) {
  const [d] = await db.select().from(hostPaymentDetails).where(eq(hostPaymentDetails.hostId, hostId));
  return d ?? null;
}

export async function savePaymentDetails(db: Database, hostId: string, input: z.infer<typeof paymentDetailsSchema>, now = new Date()) {
  await db
    .insert(hostPaymentDetails)
    .values({ hostId, ...input, updatedAt: now })
    .onConflictDoUpdate({ target: hostPaymentDetails.hostId, set: { ...input, updatedAt: now } });
  await db.insert(auditLog).values({ actorUserId: hostId, action: "host.payment_details_saved", entityType: "user", entityId: hostId, details: { bank: !!input.bsb, centrepay: !!input.centrepayReference } });
}

/** Which methods this host can take. Card needs Stripe payouts ready; the others need the host's details. */
export function methodsAvailable(details: Awaited<ReturnType<typeof getPaymentDetails>> | null, cardReady: boolean) {
  return { card: cardReady, bank_transfer: !!details?.bsb, centrepay: !!details?.centrepayReference };
}

// ---- The student chooses ----

export const methodSchema = z.object({
  bookingId: z.coerce.number().int().positive(),
  method: z.enum(["card", "bank_transfer", "centrepay"], { error: "Choose how you'll pay." }),
});

export async function setPaymentMethod(db: Database, studentId: string, input: z.infer<typeof methodSchema>, cardReady: boolean, now = new Date()) {
  await db.transaction(async (tx) => {
    const [b] = await tx.select().from(bookings).where(eq(bookings.id, input.bookingId)).for("update");
    if (!b || b.studentId !== studentId) throw new BookingError("That booking isn't there.");
    if (b.status === "cancelled" || b.status === "completed") throw new BookingError("This booking is closed.");
    const [d] = await tx.select().from(hostPaymentDetails).where(eq(hostPaymentDetails.hostId, b.hostId));
    if (!methodsAvailable(d ?? null, cardReady)[input.method]) throw new BookingError("Your host can't take that payment method yet. Message them, or choose another.");
    await tx.update(bookings).set({ paymentMethod: input.method, updatedAt: now }).where(eq(bookings.id, b.id));
    await tx.insert(auditLog).values({ actorUserId: studentId, action: "booking.payment_method_set", entityType: "booking", entityId: String(b.id), details: { from: b.paymentMethod, to: input.method } });
  });
}

// ---- Paying and confirming ----

async function chargeWithBooking(db: Database, chargeId: number) {
  const [row] = await db.select({ c: rentCharges, b: bookings }).from(rentCharges).innerJoin(bookings, eq(bookings.id, rentCharges.bookingId)).where(eq(rentCharges.id, chargeId));
  return row ?? null;
}

/** The student says they've sent a bank transfer or set up Centrepay for this amount. The host is asked to confirm. */
export async function studentSaysPaid(db: Database, studentId: string, chargeId: number, now = new Date()) {
  const row = await chargeWithBooking(db, chargeId);
  if (!row || row.b.studentId !== studentId) throw new BookingError("That payment isn't there.");
  if (row.b.paymentMethod === "card") throw new BookingError("This booking is paid by card.");
  if (row.c.status !== "due") throw new BookingError("That amount isn't waiting for payment.");
  await db.update(rentCharges).set({ studentSaysPaidAt: now }).where(eq(rentCharges.id, chargeId));
  await db.insert(auditLog).values({ actorUserId: studentId, action: "booking.student_says_paid", entityType: "rent_charge", entityId: String(chargeId) });
  return row.b;
}

/**
 * The host (or staff) confirms rent arrived by bank transfer or Centrepay. Records the
 * rent receipt, the fee in the ledger and an invoice for the fee, and confirms the
 * booking on its first payment. Once only.
 */
export async function confirmReceived(db: Database, actor: { id: string; roles: readonly Role[] }, chargeId: number, receivedOn: string, now = new Date()) {
  const today = sydneyToday(now);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(receivedOn) || receivedOn > today) throw new BookingError("Enter the date the money arrived (not in the future).");
  return db.transaction(async (tx) => {
    const [c] = await tx.select().from(rentCharges).where(eq(rentCharges.id, chargeId)).for("update");
    const [b] = c ? await tx.select().from(bookings).where(eq(bookings.id, c.bookingId)) : [];
    if (!c || !b || (b.hostId !== actor.id && !isStaff(actor.roles))) throw new BookingError("That payment isn't there.");
    if (b.paymentMethod === "card") throw new BookingError("Card payments are confirmed by Stripe, not by hand.");
    if (c.status !== "due") throw new BookingError("That amount isn't waiting for payment.");
    const [first] = await tx.select({ id: rentCharges.id }).from(rentCharges).where(and(eq(rentCharges.bookingId, b.id), eq(rentCharges.status, "due"))).orderBy(asc(rentCharges.seq)).limit(1);
    if (first?.id !== c.id) throw new BookingError("Confirm the earlier amount first.");
    const fee = applyRate(c.amountCents, await feeBpsFor(tx, b, now));
    const [l] = await tx.select({ title: listings.title }).from(listings).where(eq(listings.id, b.listingId));
    const period = `${shortDate(c.periodFrom)} to ${shortDate(addDays(c.periodTo, -1))}`;
    await tx.update(rentCharges).set({ status: "paid", paidAt: now, feeCents: fee, method: b.paymentMethod, confirmedBy: actor.id }).where(eq(rentCharges.id, c.id));
    const ref = `offline:charge:${c.id}`;
    await recordRentPayment(tx, {
      hostId: b.hostId,
      rentCents: c.amountCents,
      feeCents: fee,
      occurredOn: receivedOn,
      bookingRef: bookingRef(b.id),
      paymentIntentId: ref,
      description: `Rent, ${l?.title ?? "room"}, ${period} (${bookingRef(b.id)})`,
      method: b.paymentMethod === "centrepay" ? "Centrepay (to host)" : "Bank transfer (to host)",
      feeMethod: "Invoiced to host",
    });
    let invoice = null;
    if (fee > 0) {
      const [feeEntry] = await tx.select({ id: ledgerEntries.id }).from(ledgerEntries).where(eq(ledgerEntries.stripeObjectId, `${ref}:fee`));
      [invoice] = await tx
        .insert(feeInvoices)
        .values({ hostId: b.hostId, bookingId: b.id, chargeId: c.id, ledgerEntryId: feeEntry!.id, amountCents: fee, issuedOn: today, dueOn: addDays(today, FEE_INVOICE_DAYS), createdAt: now })
        .returning();
    }
    if (b.status === "awaiting_payment") await tx.update(bookings).set({ status: "confirmed", updatedAt: now }).where(eq(bookings.id, b.id));
    await tx.insert(auditLog).values({ actorUserId: actor.id, action: "booking.payment_confirmed", entityType: "rent_charge", entityId: String(c.id), details: { method: b.paymentMethod, amountCents: c.amountCents, feeCents: fee } });
    return { booking: b, invoice };
  });
}

// ---- Fee invoices ----

export async function invoicesForHost(db: Database, hostId: string) {
  return db
    .select({ i: feeInvoices, number: ledgerEntries.documentNumber, title: listings.title })
    .from(feeInvoices)
    .innerJoin(ledgerEntries, eq(ledgerEntries.id, feeInvoices.ledgerEntryId))
    .innerJoin(bookings, eq(bookings.id, feeInvoices.bookingId))
    .innerJoin(listings, eq(listings.id, bookings.listingId))
    .where(eq(feeInvoices.hostId, hostId))
    .orderBy(desc(feeInvoices.issuedOn), desc(feeInvoices.id));
}

export async function invoicesForStaff(db: Database) {
  return db
    .select({ i: feeInvoices, number: ledgerEntries.documentNumber, host: users.name, account: users.accountNumber })
    .from(feeInvoices)
    .innerJoin(ledgerEntries, eq(ledgerEntries.id, feeInvoices.ledgerEntryId))
    .innerJoin(users, eq(users.id, feeInvoices.hostId))
    .orderBy(asc(feeInvoices.status), asc(feeInvoices.dueOn))
    .limit(300);
}

/** Staff record that a host paid a fee invoice (by bank transfer to StudyNest). */
export async function markInvoicePaid(db: Database, staff: { id: string; roles: readonly Role[] }, invoiceId: number, paidOn: string, now = new Date()) {
  if (!isStaff(staff.roles)) throw new BookingError("Only the team can do that.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn) || paidOn > sydneyToday(now)) throw new BookingError("Enter the date the money arrived.");
  const [inv] = await db.select({ hostId: feeInvoices.hostId }).from(feeInvoices).where(eq(feeInvoices.id, invoiceId));
  if (inv?.hostId === staff.id) throw new BookingError("Someone else must record payments on your own account.");
  const [r] = await db.update(feeInvoices).set({ status: "paid", paidOn, recordedBy: staff.id }).where(and(eq(feeInvoices.id, invoiceId), eq(feeInvoices.status, "unpaid"))).returning({ id: feeInvoices.id });
  if (!r) throw new BookingError("That invoice is already paid.");
  await db.insert(auditLog).values({ actorUserId: staff.id, action: "fee_invoice.paid", entityType: "fee_invoice", entityId: String(r.id) });
}

// ---- Paying a fee invoice by card (D-063) ----

type InvoiceCheckout = import("./invoice-checkout").InvoiceCheckout;

/** Opens a Stripe payment page for one of the host's unpaid fee invoices. */
export async function startInvoicePayment(db: Database, checkout: InvoiceCheckout, hostId: string, invoiceId: number, baseUrl: string, now = new Date()) {
  const [row] = await db
    .select({ i: feeInvoices, number: ledgerEntries.documentNumber })
    .from(feeInvoices)
    .innerJoin(ledgerEntries, eq(ledgerEntries.id, feeInvoices.ledgerEntryId))
    .where(eq(feeInvoices.id, invoiceId));
  if (!row || row.i.hostId !== hostId) throw new BookingError("That invoice isn't one of yours.");
  if (row.i.status !== "unpaid") throw new BookingError(row.i.status === "paid" ? "That invoice is already paid. Thank you." : "That invoice was cancelled.");
  const session = await checkout.create({
    invoiceId,
    amountCents: row.i.amountCents,
    name: `StudyNest fee invoice ${row.number}`,
    successUrl: `${baseUrl}/host/payments/invoices/${invoiceId}/paid?session={CHECKOUT_SESSION_ID}`,
    cancelUrl: `${baseUrl}/host/payments#invoices`,
    idempotencyKey: `fee-invoice-${invoiceId}-${Math.floor(now.getTime() / 600_000)}`,
  });
  if (!session.url) throw new BookingError("Stripe didn't return a payment page. Please try again.");
  await db.update(feeInvoices).set({ checkoutSessionId: session.id }).where(eq(feeInvoices.id, invoiceId));
  return session.url;
}

/** Asks Stripe whether the invoice was paid and records it once. Trusts only Stripe. */
export async function confirmInvoicePayment(db: Database, checkout: InvoiceCheckout, invoiceId: number, sessionId: string, now = new Date()) {
  const [inv] = await db.select().from(feeInvoices).where(eq(feeInvoices.id, invoiceId));
  if (!inv) throw new BookingError("That invoice isn't there.");
  if (inv.status === "paid") return { paid: true, hostId: inv.hostId };
  if (inv.checkoutSessionId !== sessionId) throw new BookingError("That payment doesn't match this invoice.");
  const s = await checkout.retrieve(sessionId);
  if (!s.paid) return { paid: false, hostId: inv.hostId };
  if (s.invoiceId !== invoiceId || s.amountCents !== inv.amountCents) throw new BookingError("That payment doesn't match this invoice. Our team has been told.");
  const [r] = await db
    .update(feeInvoices)
    .set({ status: "paid", paidOn: sydneyToday(now) })
    .where(and(eq(feeInvoices.id, invoiceId), eq(feeInvoices.status, "unpaid")))
    .returning({ id: feeInvoices.id });
  if (r) await db.insert(auditLog).values({ actorUserId: inv.hostId, action: "fee_invoice.paid_by_card", entityType: "fee_invoice", entityId: String(invoiceId), details: { sessionId } });
  return { paid: true, hostId: inv.hostId };
}

export type { Booking };
