import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { applications, bookings, hostBackgroundChecks, hostPayoutAccounts, hostProfiles, listings, profiles, rentCharges, userRoles, users } from "@/db/schema";
import { resetAndMigrate } from "../../../tests/db-setup";
import { makeOffer, signAsStudent } from "@/modules/agreements/agreements";
import { feeInvoices, ledgerEntries as ledger } from "@/db/schema";
import { startPayment } from "./bookings";
import { confirmInvoicePayment, confirmReceived, markInvoicePaid, savePaymentDetails, setPaymentMethod, startInvoicePayment, studentSaysPaid } from "./offline";
import { answerChange, proposeFee, proposeRent, withdrawChange } from "./rates";
import { paymentWatch } from "./watch";

let db: Database;
let close: () => Promise<void>;
let room: number;
const now = new Date("2027-01-10T00:00:00Z");
const meta = { ip: null, userAgent: null };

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
  for (const [id, name, role] of [["host1", "Harper Host", "host"], ["stu", "Jordan Student", "student"], ["other", "Other Person", "student"], ["staff1", "Sam Staff", "staff"]] as const) {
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


const stu = { id: "stu", roles: ["student"] as const };
const host = { id: "host1", roles: ["host"] as const };
const staff = { id: "staff1", roles: ["staff"] as const };
const charges = (id: number) => db.select().from(rentCharges).where(eq(rentCharges.bookingId, id)).orderBy(rentCharges.seq);

describe("bank transfer and Centrepay", () => {
  it("only when the host has added details; the host confirms; the host is invoiced for the fee", async () => {
    const id = await book(20);
    await expect(setPaymentMethod(db, "stu", { bookingId: id, method: "bank_transfer" }, true, now)).rejects.toThrow(/can't take that/);
    await savePaymentDetails(db, "host1", { accountName: "H Host", bsb: "062-000", accountNumber: "12345678", centrepayReference: "555123456" });
    await setPaymentMethod(db, "stu", { bookingId: id, method: "bank_transfer" }, true, now);
    const [c1, c2] = await charges(id);
    await expect(startPayment(db, { create: async () => { throw new Error("no"); }, retrieve: async () => { throw new Error("no"); } }, c1!.id, { kind: "student", userId: "stu" }, "https://x", now)).rejects.toThrow(/bank transfer or Centrepay/);
    await studentSaysPaid(db, "stu", c1!.id, now);
    await expect(confirmReceived(db, { id: "other", roles: ["student"] }, c1!.id, "2027-01-10", now)).rejects.toThrow(/isn't there/);
    await expect(confirmReceived(db, host, c2!.id, "2027-01-10", now)).rejects.toThrow(/earlier amount/);
    await expect(confirmReceived(db, host, c1!.id, "2027-02-10", now)).rejects.toThrow(/future/);
    const out = await confirmReceived(db, host, c1!.id, "2027-01-10", now);
    expect(out.invoice).toMatchObject({ amountCents: 2600, dueOn: "2027-01-24", status: "unpaid" });
    expect((await db.select().from(bookings).where(eq(bookings.id, id)))[0]!.status).toBe("confirmed");
    const entries = await db.select().from(ledger).where(eq(ledger.stripeObjectId, `offline:charge:${c1!.id}`));
    expect(entries[0]).toMatchObject({ kind: "rent_received", amountCents: 20000, paymentMethod: "Bank transfer (to host)" });
    await expect(confirmReceived(db, host, c1!.id, "2027-01-10", now)).rejects.toThrow(/isn't waiting/);
    await expect(markInvoicePaid(db, host, out.invoice!.id, "2027-01-12", now)).rejects.toThrow(/team/);
    await markInvoicePaid(db, staff, out.invoice!.id, "2027-01-10", now);
    expect((await db.select().from(feeInvoices).where(eq(feeInvoices.id, out.invoice!.id)))[0]).toMatchObject({ status: "paid", paidOn: "2027-01-10" });
  });
});

describe("paying a fee invoice by card", () => {
  it("only the host's own unpaid invoice, confirmed with Stripe, once", async () => {
    const id = await book(20);
    await setPaymentMethod(db, "stu", { bookingId: id, method: "bank_transfer" }, true, now);
    const [c1] = await charges(id);
    const { invoice } = await confirmReceived(db, host, c1!.id, "2027-01-10", now);
    let paid = false;
    const fake = {
      create: async (input: { invoiceId: number; amountCents: number }) => ({ id: "cs_test_inv1", url: "https://checkout.stripe.test/x", paid: false, invoiceId: input.invoiceId, amountCents: input.amountCents }),
      retrieve: async () => ({ id: "cs_test_inv1", url: null, paid, invoiceId: invoice!.id, amountCents: invoice!.amountCents }),
    };
    await expect(startInvoicePayment(db, fake, "other", invoice!.id, "https://x", now)).rejects.toThrow(/isn't one of yours/);
    expect(await startInvoicePayment(db, fake, "host1", invoice!.id, "https://x", now)).toBe("https://checkout.stripe.test/x");
    await expect(confirmInvoicePayment(db, fake, invoice!.id, "cs_test_other", now)).rejects.toThrow(/doesn't match/);
    expect((await confirmInvoicePayment(db, fake, invoice!.id, "cs_test_inv1", now)).paid).toBe(false);
    paid = true;
    expect((await confirmInvoicePayment(db, fake, invoice!.id, "cs_test_inv1", now)).paid).toBe(true);
    expect((await confirmInvoicePayment(db, fake, invoice!.id, "cs_test_inv1", now)).paid).toBe(true);
    expect((await db.select().from(feeInvoices).where(eq(feeInvoices.id, invoice!.id)))[0]).toMatchObject({ status: "paid", paidOn: "2027-01-10" });
    await expect(startInvoicePayment(db, fake, "host1", invoice!.id, "https://x", now)).rejects.toThrow(/already paid/);
  });
});

describe("lowering rent or fee", () => {
  it("rent only goes down, with the other side's acceptance, on unpaid weeks", async () => {
    const id = await book(20);
    await expect(proposeRent(db, stu, { bookingId: id, rent: 21000, reason: "More please" }, now)).rejects.toThrow(/never raised/);
    await expect(proposeRent(db, { id: "other", roles: ["student"] }, { bookingId: id, rent: 15000, reason: "Cheaper" }, now)).rejects.toThrow(/isn't there/);
    const { change } = await proposeRent(db, stu, { bookingId: id, rent: 18000, reason: "Bathroom out of action" }, now);
    await expect(proposeRent(db, host, { bookingId: id, rent: 17000, reason: "Even lower" }, now)).rejects.toThrow(/already/);
    await expect(answerChange(db, stu, change.id, true, now)).rejects.toThrow(/other side/);
    await answerChange(db, host, change.id, true, now);
    expect((await db.select().from(bookings).where(eq(bookings.id, id)))[0]!.weeklyRentCents).toBe(18000);
    expect((await charges(id)).every((c) => c.amountCents === 18000)).toBe(true);
    const again = await proposeRent(db, host, { bookingId: id, rent: 17500, reason: "Goodwill" }, now);
    await withdrawChange(db, host, again.change.id, now);
  });

  it("the fee only goes down, offered by staff and accepted by the host", async () => {
    const id = await book(20);
    await expect(proposeFee(db, host, { bookingId: id, percent: 1000, reason: "Please" }, now)).rejects.toThrow(/team/);
    await expect(proposeFee(db, staff, { bookingId: id, percent: 1500, reason: "Up" }, now)).rejects.toThrow(/only be lowered/);
    const { change } = await proposeFee(db, staff, { bookingId: id, percent: 1000, reason: "Founding host" }, now);
    await expect(answerChange(db, stu, change.id, true, now)).rejects.toThrow(/other side/);
    await answerChange(db, host, change.id, true, now);
    expect((await db.select().from(bookings).where(eq(bookings.id, id)))[0]!.feeBps).toBe(1000);
  });
});

describe("payment watch", () => {
  it("flags late rent and unpaid invoices", async () => {
    const later = new Date("2027-03-01T00:00:00Z");
    const items = await paymentWatch(db, later);
    const kinds = new Set(items.map((i) => i.kind));
    expect(kinds.has("Rent overdue")).toBe(true);
    expect(kinds.has("Moved off card payments")).toBe(true);
  });
});
