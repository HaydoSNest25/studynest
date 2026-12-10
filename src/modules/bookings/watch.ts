// Payment watch (D-024): signs that rent may be going around StudyNest, or isn't
// being paid, for staff to look into. Worked out fresh each time; nothing is
// stored, and nothing happens to anyone automatically.
import { and, asc, eq, inArray, isNotNull, lt, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { auditLog, bookings, feeInvoices, listings, rentCharges, users } from "@/db/schema";
import { sydneyToday } from "@/modules/ledger/ledger";

export const LATE_DAYS = 7;
export const UNCONFIRMED_DAYS = 5;

const addDays = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

export type WatchItem = { kind: string; bookingId: number; title: string; detail: string; since: string };

export async function paymentWatch(db: Database, now = new Date()): Promise<WatchItem[]> {
  const today = sydneyToday(now);
  const base = db
    .select({ c: rentCharges, b: bookings, title: listings.title })
    .from(rentCharges)
    .innerJoin(bookings, eq(bookings.id, rentCharges.bookingId))
    .innerJoin(listings, eq(listings.id, bookings.listingId));

  // 1. Rent more than a week overdue on a live booking: paid elsewhere, or not paid at all.
  const late = await base
    .where(and(eq(rentCharges.status, "due"), lt(rentCharges.dueOn, addDays(today, -LATE_DAYS)), inArray(bookings.status, ["awaiting_payment", "confirmed"])))
    .orderBy(asc(rentCharges.dueOn));
  // 2. The student says they paid by bank transfer or Centrepay, but the host hasn't confirmed.
  const unconfirmed = await base
    .where(and(eq(rentCharges.status, "due"), isNotNull(rentCharges.studentSaysPaidAt), lt(rentCharges.studentSaysPaidAt, new Date(now.getTime() - UNCONFIRMED_DAYS * 86_400_000))))
    .orderBy(asc(rentCharges.studentSaysPaidAt));
  // 3. Hosts not paying StudyNest's fee invoices.
  const invoices = await db
    .select({ i: feeInvoices, host: users.name, title: listings.title })
    .from(feeInvoices)
    .innerJoin(users, eq(users.id, feeInvoices.hostId))
    .innerJoin(bookings, eq(bookings.id, feeInvoices.bookingId))
    .innerJoin(listings, eq(listings.id, bookings.listingId))
    .where(and(eq(feeInvoices.status, "unpaid"), lt(feeInvoices.dueOn, today)));
  // 4. Bookings cancelled after signing with nothing paid: the stay may have gone ahead privately.
  const cancelled = await db
    .select({ b: bookings, title: listings.title })
    .from(bookings)
    .innerJoin(listings, eq(listings.id, bookings.listingId))
    .where(and(eq(bookings.status, "cancelled"), sql`${bookings.updatedAt} > now() - interval '90 days'`));
  // 5. Switched away from card, in the last 90 days.
  const switched = await db
    .select({ entityId: auditLog.entityId, at: auditLog.occurredAt, details: auditLog.details })
    .from(auditLog)
    .where(and(eq(auditLog.action, "booking.payment_method_set"), sql`${auditLog.occurredAt} > now() - interval '90 days'`, sql`${auditLog.details}->>'from' = 'card'`, sql`${auditLog.details}->>'to' <> 'card'`));

  const items: WatchItem[] = [];
  const seenLate = new Set<number>();
  for (const r of late) {
    if (seenLate.has(r.b.id)) continue;
    seenLate.add(r.b.id);
    items.push({ kind: "Rent overdue", bookingId: r.b.id, title: r.title ?? "Room", detail: `${(r.c.amountCents / 100).toFixed(2)} due ${r.c.dueOn}, not paid through StudyNest${r.c.studentSaysPaidAt ? " (student says paid)" : ""}.`, since: r.c.dueOn });
  }
  for (const r of unconfirmed) {
    if (seenLate.has(r.b.id)) continue;
    items.push({ kind: "Payment not confirmed by host", bookingId: r.b.id, title: r.title ?? "Room", detail: `Student says they paid ${r.b.paymentMethod === "centrepay" ? "by Centrepay" : "by bank transfer"}; the host hasn't confirmed it.`, since: r.c.studentSaysPaidAt!.toISOString().slice(0, 10) });
  }
  for (const r of invoices) {
    items.push({ kind: "Fee invoice overdue", bookingId: r.i.bookingId, title: r.title ?? "Room", detail: `${r.host} hasn't paid an invoice of ${(r.i.amountCents / 100).toFixed(2)} due ${r.i.dueOn}.`, since: r.i.dueOn });
  }
  for (const r of cancelled) {
    items.push({ kind: "Cancelled after signing", bookingId: r.b.id, title: r.title ?? "Room", detail: "Signed, then cancelled before any rent was paid. Check the stay didn't go ahead privately.", since: r.b.updatedAt.toISOString().slice(0, 10) });
  }
  for (const r of switched) {
    const id = Number(r.entityId);
    if (Number.isSafeInteger(id)) items.push({ kind: "Moved off card payments", bookingId: id, title: "", detail: `Switched from card to ${(r.details as { to?: string })?.to === "centrepay" ? "Centrepay" : "bank transfer"}. Fine if confirmed payments keep coming.`, since: r.at.toISOString().slice(0, 10) });
  }
  return items.sort((a, b) => a.since.localeCompare(b.since));
}
