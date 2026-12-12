// Daily reminder emails (D-035): rent due in 3 days, rent 2 days overdue, and an offer
// that expires within 2 days. Each is sent once (reminders_sent), only to people who
// haven't turned reminders off, and only for rent the student pays themselves.
import { and, eq, gt, inArray, lte, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { agreements, bookingBonds, bookings, listings, remindersSent, rentCharges, users } from "@/db/schema";
import type { AuState } from "@/lib/au-states";
import { BOND_RULES } from "@/lib/tenancy-rules";
import { formatAud } from "@/lib/money";
import type { Email, SendEmail } from "@/modules/email/send-email";
import { bondLodgeEmail, offerExpiringEmail, rentDueEmail, rentOverdueEmail } from "@/modules/email/templates";
import { sydneyToday } from "@/modules/ledger/ledger";

const DAY = 86_400_000;
const shift = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
const longDate = (iso: string) => new Intl.DateTimeFormat("en-AU", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

type Planned = { kind: "rent_due" | "rent_overdue" | "offer_expiring" | "bond_lodge"; refId: number; email: Email };

export async function plannedReminders(db: Database, siteUrl: string, now = new Date()): Promise<Planned[]> {
  const today = sydneyToday(now);
  const out: Planned[] = [];
  const link = (path: string) => new URL(path, siteUrl).toString();

  const charges = await db
    .select({ id: rentCharges.id, dueOn: rentCharges.dueOn, amountCents: rentCharges.amountCents, bookingId: bookings.id, title: listings.title, email: users.email, name: users.name })
    .from(rentCharges)
    .innerJoin(bookings, eq(bookings.id, rentCharges.bookingId))
    .innerJoin(listings, eq(listings.id, bookings.listingId))
    .innerJoin(users, eq(users.id, bookings.studentId))
    .where(
      and(
        eq(rentCharges.status, "due"),
        inArray(rentCharges.dueOn, [shift(today, 3), shift(today, -2)]),
        inArray(bookings.status, ["awaiting_payment", "confirmed"]),
        eq(bookings.payer, "student"),
        eq(users.status, "active"),
        eq(users.emailReminders, true),
        sql`${rentCharges.studentSaysPaidAt} is null`,
      ),
    );
  for (const c of charges) {
    const url = link(`/bookings/${c.bookingId}`);
    const title = c.title ?? "your room";
    out.push(
      c.dueOn > today
        ? { kind: "rent_due", refId: c.id, email: rentDueEmail(c.email, c.name, title, formatAud(c.amountCents), longDate(c.dueOn), url) }
        : { kind: "rent_overdue", refId: c.id, email: rentOverdueEmail(c.email, c.name, title, formatAud(c.amountCents), longDate(c.dueOn), url) },
    );
  }

  const offers = await db
    .select({ id: agreements.id, title: listings.title, email: users.email, name: users.name })
    .from(agreements)
    .innerJoin(listings, eq(listings.id, agreements.listingId))
    .innerJoin(users, eq(users.id, agreements.studentId))
    .where(and(eq(agreements.status, "offered"), gt(agreements.expiresAt, now), lte(agreements.expiresAt, new Date(now.getTime() + 2 * DAY)), eq(users.status, "active"), eq(users.emailReminders, true)));
  for (const o of offers) out.push({ kind: "offer_expiring", refId: o.id, email: offerExpiringEmail(o.email, o.name, o.title ?? "a room", link(`/agreements/${o.id}`)) });

  // D-075: a bond paid to the host must be lodged with the state's bond authority. Remind the host 2 days before our date.
  const bonds = await db
    .select({ id: bookingBonds.bookingId, lodgeBy: bookingBonds.lodgeBy, amountCents: bookingBonds.amountCents, state: bookingBonds.state, title: listings.title, email: users.email, name: users.name })
    .from(bookingBonds)
    .innerJoin(bookings, eq(bookings.id, bookingBonds.bookingId))
    .innerJoin(listings, eq(listings.id, bookings.listingId))
    .innerJoin(users, eq(users.id, bookings.hostId))
    .where(and(eq(bookingBonds.status, "paid_to_host"), lte(bookingBonds.lodgeBy, shift(today, 2)), eq(users.status, "active")));
  for (const b of bonds) {
    const rule = BOND_RULES[b.state as AuState] ?? BOND_RULES.NSW;
    out.push({ kind: "bond_lodge", refId: b.id, email: bondLodgeEmail(b.email, b.name, b.title ?? "your place", formatAud(b.amountCents), rule.authority, longDate(b.lodgeBy!), link(`/bookings/${b.id}#bond`)) });
  }
  return out;
}

/** Sends today's reminders. Claims each one first, so a repeat run (or two at once) never doubles up. */
export async function sendReminders(db: Database, send: SendEmail, siteUrl: string, now = new Date()) {
  let sent = 0;
  let failed = 0;
  for (const r of await plannedReminders(db, siteUrl, now)) {
    const claimed = await db.insert(remindersSent).values({ kind: r.kind, refId: r.refId, sentAt: now }).onConflictDoNothing().returning({ kind: remindersSent.kind });
    if (!claimed.length) continue;
    try {
      await send(r.email);
      sent++;
    } catch {
      // Let tomorrow's run try again.
      await db.delete(remindersSent).where(and(eq(remindersSent.kind, r.kind), eq(remindersSent.refId, r.refId)));
      failed++;
    }
  }
  return { sent, failed };
}
