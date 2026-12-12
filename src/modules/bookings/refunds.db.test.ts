import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { applications, bookingRefunds, bookings, feeInvoices, hostBackgroundChecks, hostPayoutAccounts, hostProfiles, ledgerEntries, listings, profiles, rentCharges, staffPermissions, userRoles, users } from "@/db/schema";
import { resetAndMigrate } from "../../../tests/db-setup";
import { makeOffer, signAsStudent } from "@/modules/agreements/agreements";
import { recordRentPayment } from "@/modules/ledger/ledger";
import { confirmReceived, savePaymentDetails, setPaymentMethod } from "./offline";
import { answerRefund, cancelRules, changePolicySetting, hostCancel, hostPaidRefund, processRefunds, quoteForStudent, retryRefund, staffRefund, studentCancel, type Refunder } from "./refunds";

let db: Database;
let close: () => Promise<void>;
let room: number;
const signedAt = new Date("2027-01-10T00:00:00Z");
const meta = { ip: null, userAgent: null };
const host = { id: "host1", roles: ["host"] as const };
const staff = { id: "staff1", roles: ["staff"] as const };
const staff2 = { id: "staff2", roles: ["staff"] as const };

async function book(weeks: number, startsOn = "2027-03-01") {
  await db.update(applications).set({ status: "withdrawn" }).where(eq(applications.studentId, "stu"));
  const [a] = await db
    .insert(applications)
    .values({ listingId: room, studentId: "stu", moveInOn: startsOn, weeks, message: "I would love to stay in this room please.", weeklyPriceCents: 20000, status: "shortlisted" })
    .returning({ id: applications.id });
  const { agreement } = await makeOffer(db, "host1", { applicationId: a!.id, startsOn, weeks, noticeWeeks: 2, typedName: "Harper Host", consent: "on" }, meta, signedAt);
  const out = await signAsStudent(db, "stu", { agreementId: agreement.id, typedName: "Jordan Student", consent: "on", sha256: agreement.bodySha256 }, meta, signedAt);
  await db.update(bookings).set({ createdAt: signedAt }).where(eq(bookings.id, out.bookingId));
  return out.bookingId;
}

/** Pays the first amount by card, as Stripe would confirm it. */
async function payByCard(bookingId: number) {
  const [c] = await db.select().from(rentCharges).where(eq(rentCharges.bookingId, bookingId)).orderBy(rentCharges.seq).limit(1);
  const pi = `pi_test${bookingId}`;
  const fee = Math.round(c!.amountCents * 0.13);
  await db.update(rentCharges).set({ status: "paid", paidAt: signedAt, paymentIntentId: pi, feeCents: fee, method: "card" }).where(eq(rentCharges.id, c!.id));
  await recordRentPayment(db as never, { hostId: "host1", rentCents: c!.amountCents, feeCents: fee, occurredOn: "2027-01-10", bookingRef: `B${bookingId}`, paymentIntentId: pi, description: "Rent, test" });
  await db.update(bookings).set({ status: "confirmed" }).where(eq(bookings.id, bookingId));
  return c!;
}

function fakeStripe(fail = false) {
  const calls: { accountId: string; paymentIntentId: string; amountCents: number; idempotencyKey: string }[] = [];
  const refunder: Refunder = {
    async refund(accountId, input) {
      if (fail) throw new Error("card_declined");
      calls.push({ accountId, ...input });
      return { id: `re_${calls.length}${input.paymentIntentId.slice(-3)}`, status: "succeeded" };
    },
  };
  return { refunder, calls };
}

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  for (const [id, name, role] of [["host1", "Harper Host", "host"], ["stu", "Jordan Student", "student"], ["staff1", "Sam Staff", "staff"], ["staff2", "Kai Staff", "staff"]] as const) {
    await db.insert(users).values({ id, name, email: `${id}@example.com`, emailVerified: true });
    await db.insert(userRoles).values({ userId: id, role });
  }
  await db.insert(staffPermissions).values([{ userId: "staff1", permission: "money" }, { userId: "staff2", permission: "money" }]);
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

describe("student cancels (D-072)", () => {
  it("refunds a short stay less one week 7-27 days out, on the host's Stripe account, with the fee in proportion", async () => {
    const id = await book(10);
    const paid = await payByCard(id);
    const now = new Date("2027-02-15T01:00:00Z");
    const [b] = await db.select().from(bookings).where(eq(bookings.id, id));
    expect(await quoteForStudent(db, b!, now)).toMatchObject({ rule: "mid", keepCents: 20000, refundCents: 180000 });
    await expect(studentCancel(db, "host1", id, now)).rejects.toThrow(/isn't there/);
    const out = await studentCancel(db, "stu", id, now);
    expect(out.refunds).toHaveLength(1);
    expect((await db.select().from(bookings).where(eq(bookings.id, id)))[0]!.status).toBe("cancelled");

    const { refunder, calls } = fakeStripe();
    expect(await processRefunds(db, refunder, id, now)).toEqual({ done: 1, failed: 0 });
    expect(calls[0]).toMatchObject({ accountId: "acct_host1", paymentIntentId: paid.paymentIntentId ?? `pi_test${id}`, amountCents: 180000 });
    // Again: nothing left to send.
    expect(await processRefunds(db, refunder, id, now)).toEqual({ done: 0, failed: 0 });
    const refunded = await db.select().from(ledgerEntries).where(eq(ledgerEntries.kind, "rent_refunded"));
    expect(refunded[0]).toMatchObject({ amountCents: 180000 });
    const feeBack = await db.select().from(ledgerEntries).where(eq(ledgerEntries.kind, "management_fee_refunded"));
    expect(feeBack[0]!.amountCents).toBe(Math.floor((Math.round(200000 * 0.13) * 180000) / 200000));
  });
});

describe("host cancels", () => {
  it("refunds in full and pauses the host's rooms", async () => {
    const id = await book(10, "2027-04-05");
    await payByCard(id);
    const now = new Date("2027-02-15T01:00:00Z");
    await expect(hostCancel(db, "stu", { bookingId: id, reason: "Family emergency at home" }, now)).rejects.toThrow(/isn't there/);
    const out = await hostCancel(db, "host1", { bookingId: id, reason: "Family emergency at home" }, now);
    expect(out.pausedRooms).toBe(1);
    const [r] = await db.select().from(bookingRefunds).where(eq(bookingRefunds.bookingId, id));
    expect(r).toMatchObject({ amountCents: 200000, rule: "host_cancelled", status: "processing" });
    expect((await db.select().from(listings).where(eq(listings.id, room)))[0]!.status).toBe("paused");
    await db.update(listings).set({ status: "approved" }).where(eq(listings.id, room));
  });
});

describe("staff refunds", () => {
  it("needs a second team member above the limit, and failed refunds can be sent again", async () => {
    const id = await book(10, "2027-05-03");
    await payByCard(id);
    await expect(staffRefund(db, { id: "stu", roles: ["student"] }, { bookingId: id, amount: 1000, reason: "Room was not as described" })).rejects.toThrow(/Finance/);
    await expect(staffRefund(db, staff, { bookingId: id, amount: 300000, reason: "Room was not as described" })).rejects.toThrow(/At most/);
    const big = await staffRefund(db, staff, { bookingId: id, amount: 60000, reason: "Room was not as described" });
    expect(big.needsSecond).toBe(true);
    await expect(answerRefund(db, staff, big.refunds[0]!.id, true)).rejects.toThrow(/Another team member/);
    await answerRefund(db, staff2, big.refunds[0]!.id, true);
    const bad = fakeStripe(true);
    expect(await processRefunds(db, bad.refunder, id)).toEqual({ done: 0, failed: 1 });
    expect((await db.select().from(bookingRefunds).where(eq(bookingRefunds.id, big.refunds[0]!.id)))[0]).toMatchObject({ status: "failed", failure: "card_declined" });
    await retryRefund(db, staff, big.refunds[0]!.id);
    expect(await processRefunds(db, fakeStripe().refunder, id)).toEqual({ done: 1, failed: 0 });
    const small = await staffRefund(db, staff, { bookingId: id, amount: 5000, reason: "Re-let one night" });
    expect(small.needsSecond).toBe(false);
  });
});

describe("bank transfer refunds", () => {
  it("the host pays back and the unpaid fee invoice is cancelled", async () => {
    await savePaymentDetails(db, "host1", { accountName: "H Host", bsb: "062-000", accountNumber: "12345678", centrepayReference: "555123456" });
    const id = await book(10, "2027-06-07");
    await setPaymentMethod(db, "stu", { bookingId: id, method: "bank_transfer" }, true, signedAt);
    const [c] = await db.select().from(rentCharges).where(eq(rentCharges.bookingId, id));
    const { invoice } = await confirmReceived(db, host, c!.id, "2027-01-10", signedAt);
    const now = new Date("2027-01-11T01:00:00Z");
    const out = await studentCancel(db, "stu", id, now);
    expect(out.quote.rule).toBe("cooling_off");
    expect(out.refunds[0]).toMatchObject({ status: "awaiting_host", amountCents: 200000 });
    await expect(hostPaidRefund(db, { id: "stu", roles: ["student"] }, out.refunds[0]!.id, "2027-01-11", now)).rejects.toThrow(/isn't there/);
    await hostPaidRefund(db, host, out.refunds[0]!.id, "2027-01-11", now);
    expect((await db.select().from(feeInvoices).where(eq(feeInvoices.id, invoice!.id)))[0]!.status).toBe("cancelled");
  });
});

describe("policy settings", () => {
  it("are versioned and keep the late window shorter than the early one", async () => {
    await expect(changePolicySetting(db, { key: "cancel_late_days", value: 40, reason: "Testing order", actorId: "staff1" })).rejects.toThrow(/shorter/);
    await changePolicySetting(db, { key: "cancel_late_keep_weeks", value: 3, reason: "Testing change", actorId: "staff1" }, new Date(Date.now() - 1000));
    expect((await cancelRules(db)).lateKeepWeeks).toBe(3);
  });
});
