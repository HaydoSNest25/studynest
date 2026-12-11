import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { applications, bookings, hostBackgroundChecks, hostPayoutAccounts, hostProfiles, ledgerEntries, listings, profiles, rentCharges, userRoles, users } from "@/db/schema";
import { resetAndMigrate } from "../../../tests/db-setup";
import { makeOffer, signAsStudent } from "@/modules/agreements/agreements";
import type { CheckoutSession, RentCheckout } from "./checkout";
import { confirmPayment, getBooking, getBookingByToken, setPayer, startPayment } from "./bookings";

let db: Database;
let close: () => Promise<void>;
let room: number;
const now = new Date("2027-01-10T00:00:00Z");
const meta = { ip: null, userAgent: null };

/** A pretend Stripe: sessions are made unpaid; pay() marks one paid. */
function fakeCheckout() {
  const sessions = new Map<string, CheckoutSession & { feeOnCreate: number }>();
  let n = 0;
  const api: RentCheckout & { pay(id: string): void; created: { accountId: string; feeCents: number }[] } = {
    created: [],
    async create(input) {
      const id = `cs_test_${++n}`;
      api.created.push({ accountId: input.accountId, feeCents: input.feeCents });
      sessions.set(id, { id, url: `https://checkout.stripe.com/${id}`, paid: false, paymentIntentId: null, amountCents: input.amountCents, feeCents: null, chargeId: input.chargeId, feeOnCreate: input.feeCents });
      return sessions.get(id)!;
    },
    async retrieve(_acct, id) {
      return sessions.get(id)!;
    },
    pay(id) {
      const s = sessions.get(id)!;
      sessions.set(id, { ...s, paid: true, paymentIntentId: `pi_${id.slice(8)}`, feeCents: s.feeOnCreate });
    },
  };
  return api;
}

async function book(weeks: number) {
  await db.update(applications).set({ status: "withdrawn" }).where(eq(applications.studentId, "stu"));
  const [a] = await db
    .insert(applications)
    .values({ listingId: room, studentId: "stu", moveInOn: "2027-02-15", weeks, message: "I would love to stay in this room please.", weeklyPriceCents: 20000, status: "shortlisted" })
    .returning({ id: applications.id });
  const { agreement } = await makeOffer(db, "host1", { applicationId: a!.id, startsOn: "2027-02-15", weeks, noticeWeeks: 2, typedName: "Harper Host", consent: "on" }, meta, now);
  const out = await signAsStudent(db, "stu", { agreementId: agreement.id, typedName: "Jordan Student", consent: "on", sha256: agreement.bodySha256 }, meta, now);
  return out.bookingId;
}

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  for (const [id, name, role] of [["host1", "Harper Host", "host"], ["stu", "Jordan Student", "student"], ["other", "Other Person", "student"]] as const) {
    await db.insert(users).values({ id, name, email: `${id}@example.com`, emailVerified: true });
    await db.insert(userRoles).values({ userId: id, role });
  }
  await db.insert(profiles).values({ userId: "stu", givenName: "Jordan", familyName: "Student" });
  await db.insert(hostProfiles).values({ userId: "host1", status: "approved", adultsInHome: 1 });
  await db.insert(hostBackgroundChecks).values({ hostId: "host1", subjectName: "Harper", subjectIsHost: true, provider: "manual", status: "clear", checkedOn: "2026-01-01", expiresOn: "2099-01-01" });
  await db.insert(hostPayoutAccounts).values({ userId: "host1", stripeAccountId: "acct_host1", chargesEnabled: true });
  room = (
    await db
      .insert(listings)
      .values({ hostId: "host1", status: "approved", accommodationType: "room_in_home", title: "Garden room", suburb: "Kooringal", town: "Wagga Wagga", postcode: "2650", streetAddress: "7 Hidden Lane", weeklyPriceCents: 20000, billsIncluded: true, straNumber: "PID-STRA-12345" })
      .returning({ id: listings.id })
  )[0]!.id;
});
afterAll(async () => close());

describe("bookings", () => {
  it("a short stay is one upfront payment and records the STRA number", async () => {
    const id = await book(6);
    const [b] = await db.select().from(bookings).where(eq(bookings.id, id));
    expect(b).toMatchObject({ plan: "upfront", status: "awaiting_payment", straNumber: "PID-STRA-12345", weeks: 6 });
    const charges = await db.select().from(rentCharges).where(eq(rentCharges.bookingId, id));
    expect(charges).toMatchObject([{ seq: 1, amountCents: 120000, dueOn: "2027-01-10", status: "due" }]);
  });

  it("a long stay is weekly; only the student, host or staff can see it; a pay link shows it too", async () => {
    const id = await book(20);
    expect(await db.select().from(rentCharges).where(eq(rentCharges.bookingId, id))).toHaveLength(20);
    expect(await getBooking(db, { id: "other", roles: ["student"] }, id)).toBeNull();
    const mine = await getBooking(db, { id: "stu", roles: ["student"] }, id);
    expect(mine).toMatchObject({ role: "student", owingCents: 400000, paidCents: 0, hostCanTakePayments: true });
    expect((await getBookingByToken(db, mine!.booking.payToken))!.booking.id).toBe(id);
    expect(await getBookingByToken(db, "x".repeat(32))).toBeNull();
  });

  it("pays in order, records the rent and fee once, and confirms the booking", async () => {
    const id = await book(20);
    const charges = await db.select().from(rentCharges).where(eq(rentCharges.bookingId, id)).orderBy(rentCharges.seq);
    const stripe = fakeCheckout();
    const base = "https://studynest.test";
    await expect(startPayment(db, stripe, charges[1]!.id, { kind: "student", userId: "stu" }, base, now)).rejects.toThrow(/earlier amount/);
    await expect(startPayment(db, stripe, charges[0]!.id, { kind: "student", userId: "other" }, base, now)).rejects.toThrow(/isn't there/);
    const url = await startPayment(db, stripe, charges[0]!.id, { kind: "student", userId: "stu" }, base, now);
    expect(url).toMatch(/^https:\/\/checkout\.stripe\.com\//);
    // 13% of $200 (from the seeded management fee setting), taken on the host's own account.
    expect(stripe.created[0]).toEqual({ accountId: "acct_host1", feeCents: 2600 });

    expect((await confirmPayment(db, stripe, charges[0]!.id, undefined, now)).paid).toBe(false);
    stripe.pay("cs_test_1");
    const first = await confirmPayment(db, stripe, charges[0]!.id, undefined, now);
    expect(first).toMatchObject({ paid: true, newlyPaid: true });
    expect((await confirmPayment(db, stripe, charges[0]!.id, undefined, now)).newlyPaid).toBe(false);

    const [b] = await db.select().from(bookings).where(eq(bookings.id, id));
    expect(b!.status).toBe("confirmed");
    const ledger = await db.select().from(ledgerEntries).where(eq(ledgerEntries.hostId, "host1"));
    expect(ledger.map((e) => [e.kind, e.amountCents])).toEqual([["rent_received", 20000], ["management_fee", 2600]]);
    expect(ledger[0]!.bookingRef).toBe(`SN-BK-${String(id).padStart(5, "0")}`);

    // An organisation pays the next week through the pay link.
    const token = b!.payToken;
    await expect(startPayment(db, stripe, charges[1]!.id, { kind: "link", token: "y".repeat(32) }, base, now)).rejects.toThrow(/isn't there/);
    await startPayment(db, stripe, charges[1]!.id, { kind: "link", token }, base, now);
    await expect(startPayment(db, stripe, charges[0]!.id, { kind: "link", token }, base, now)).rejects.toThrow(/already paid/);
  });

  it("won't take payment until the host can receive it", async () => {
    const id = await book(20);
    const [c] = await db.select().from(rentCharges).where(eq(rentCharges.bookingId, id)).orderBy(rentCharges.seq).limit(1);
    await db.update(hostPayoutAccounts).set({ chargesEnabled: false });
    await expect(startPayment(db, fakeCheckout(), c!.id, { kind: "student", userId: "stu" }, "https://x", now)).rejects.toThrow(/setting up payments/);
    await db.update(hostPayoutAccounts).set({ chargesEnabled: true });
  });

  it("the student can say an organisation pays", async () => {
    const id = await book(20);
    await setPayer(db, "stu", { bookingId: id, payer: "organisation", payerName: "Charles Sturt University" });
    expect((await db.select().from(bookings).where(eq(bookings.id, id)))[0]).toMatchObject({ payer: "organisation", payerName: "Charles Sturt University" });
    await expect(setPayer(db, "other", { bookingId: id, payer: "student" })).rejects.toThrow(/isn't there/);
    await setPayer(db, "stu", { bookingId: id, payer: "student" });
    expect((await db.select().from(bookings).where(eq(bookings.id, id)))[0]!.payerName).toBeNull();
  });
});

describe("student photo (D-032)", () => {
  it("hosts see it only once they have a booking with the student; staff and the student always", async () => {
    const { studentPhotoForViewer } = await import("@/modules/students/student-photo");
    const { studentProfiles } = await import("@/db/schema");
    await db.insert(studentProfiles).values({ userId: "stu" }).onConflictDoNothing();
    await db.update(studentProfiles).set({ photoKey: "students/x.jpg" }).where(eq(studentProfiles.userId, "stu"));
    await db.update(bookings).set({ status: "cancelled" }).where(eq(bookings.studentId, "stu"));
    const hostView = () => studentPhotoForViewer(db, "stu", { id: "host1", roles: ["host"] });
    expect(await hostView()).toBeNull();
    expect(await studentPhotoForViewer(db, "stu", { id: "stu", roles: ["student"] })).toBe("students/x.jpg");
    expect(await studentPhotoForViewer(db, "stu", { id: "staff", roles: ["staff"] })).toBe("students/x.jpg");
    expect(await studentPhotoForViewer(db, "stu", { id: "other", roles: ["student"] })).toBeNull();
    expect(await studentPhotoForViewer(db, "stu", null)).toBeNull();
    await book(20);
    expect(await hostView()).toBe("students/x.jpg");
  });
});

describe("reminder emails (D-035)", () => {
  it("rent due in 3 days and 2 days overdue are emailed once, to people who want reminders", async () => {
    const { sendReminders, plannedReminders } = await import("@/modules/reminders/reminders");
    const { users: usersTable } = await import("@/db/schema");
    await db.update(bookings).set({ status: "cancelled" });
    const id = await book(20);
    await db.update(bookings).set({ status: "confirmed" }).where(eq(bookings.id, id));
    const charges = (await db.select().from(rentCharges).where(eq(rentCharges.bookingId, id))).sort((a, b) => a.seq - b.seq);
    const due = charges[2]!;
    const threeBefore = new Date(Date.parse(`${due.dueOn}T02:00:00Z`) - 3 * 86_400_000); // 1pm in Sydney
    const outbox: { to: string; subject: string }[] = [];
    const send = async (e: { to: string; subject: string }) => void outbox.push(e);
    expect(await sendReminders(db, send, "https://studynest.au", threeBefore)).toEqual({ sent: 1, failed: 0 });
    expect(outbox[0]).toMatchObject({ to: "stu@example.com", subject: expect.stringMatching(/^Rent of \$\d.* is due/) });
    expect(await sendReminders(db, send, "https://studynest.au", threeBefore)).toEqual({ sent: 0, failed: 0 });

    const twoAfter = new Date(Date.parse(`${due.dueOn}T02:00:00Z`) + 2 * 86_400_000);
    const planned = await plannedReminders(db, "https://studynest.au", twoAfter);
    expect(planned.map((p) => p.kind)).toContain("rent_overdue");
    await db.update(usersTable).set({ emailReminders: false }).where(eq(usersTable.id, "stu"));
    expect(await plannedReminders(db, "https://studynest.au", twoAfter)).toEqual([]);
    await db.update(usersTable).set({ emailReminders: true }).where(eq(usersTable.id, "stu"));
  });

  it("an offer about to expire gets one nudge", async () => {
    const { plannedReminders } = await import("@/modules/reminders/reminders");
    const { agreements } = await import("@/db/schema");
    await db.update(applications).set({ status: "withdrawn" }).where(eq(applications.studentId, "stu"));
    const [a] = await db
      .insert(applications)
      .values({ listingId: room, studentId: "stu", moveInOn: "2027-03-01", weeks: 20, message: "I would love to stay in this room please.", weeklyPriceCents: 20000, status: "shortlisted" })
      .returning({ id: applications.id });
    const { agreement } = await makeOffer(db, "host1", { applicationId: a!.id, startsOn: "2027-03-01", weeks: 20, noticeWeeks: 2, typedName: "Harper Host", consent: "on" }, meta, now);
    const [row] = await db.select({ expiresAt: agreements.expiresAt }).from(agreements).where(eq(agreements.id, agreement.id));
    const dayBefore = new Date(row!.expiresAt.getTime() - 86_400_000);
    expect((await plannedReminders(db, "https://studynest.au", dayBefore)).filter((p) => p.kind === "offer_expiring").map((p) => p.refId)).toEqual([agreement.id]);
    expect((await plannedReminders(db, "https://studynest.au", now)).filter((p) => p.kind === "offer_expiring")).toEqual([]);
  });
});
