import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { bookings, feeInvoices, hostBillingMethods, hostProfiles, ledgerEntries, listings, rentCharges, userRoles, users, agreements, agreementTemplates, applications } from "@/db/schema";
import { resetAndMigrate } from "../../../tests/db-setup";
import { autoChargeDueInvoices, finishBillingSetup, isActive, startBillingSetup } from "./methods";
import type { BillingStripe, ChargeResult } from "./stripe-billing";

let db: Database;
let close: () => Promise<void>;
const now = new Date("2027-03-10T00:00:00Z");

function fakeStripe(outcome: () => ChargeResult) {
  const calls: string[] = [];
  const s: BillingStripe = {
    createCustomer: async () => (calls.push("customer"), "cus_test1"),
    startSetup: async () => (calls.push("setup"), { id: "cs_test_setup1", url: "https://stripe.test/setup" }),
    finishSetup: async () => ({ paymentMethodId: "pm_test1", type: "card", label: "Visa ending 4242", expires: "2030-12" }),
    charge: async () => (calls.push("charge"), outcome()),
    chargeStatus: async () => (calls.push("status"), outcome()),
  };
  return { s, calls };
}

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  await db.insert(users).values({ id: "h1", name: "Harper Host", email: "h1@example.com", emailVerified: true });
  await db.insert(userRoles).values({ userId: "h1", role: "host" });
  await db.insert(hostProfiles).values({ userId: "h1", status: "approved" });
});
afterAll(async () => close());

describe("card or direct debit on file", () => {
  it("needs consent, then saves only what Stripe confirms", async () => {
    const { s } = fakeStripe(() => ({ paymentIntentId: "pi_1", status: "succeeded" }));
    const user = { id: "h1", name: "Harper Host", email: "h1@example.com" };
    await expect(startBillingSetup(db, s, user, false, "https://x")).rejects.toThrow(/agree/);
    expect(await startBillingSetup(db, s, user, true, "https://x")).toBe("https://stripe.test/setup");
    await expect(finishBillingSetup(db, s, "h1", "cs_test_other", now)).rejects.toThrow(/doesn't match/);
    expect(await finishBillingSetup(db, s, "h1", "cs_test_setup1", now)).toMatchObject({ label: "Visa ending 4242" });
    const [m] = await db.select().from(hostBillingMethods).where(eq(hostBillingMethods.userId, "h1"));
    expect(isActive(m!, now)).toBe(true);
    expect(isActive({ ...m!, expires: "2027-02" }, now)).toBe(false);
    expect(isActive({ ...m!, consentedAt: null }, now)).toBe(false);
  });
});

describe("automatic charging of fee invoices", () => {
  it("charges due invoices, waits on direct debits, and backs off after a decline", async () => {
    // Minimal rows a fee invoice points at.
    const [tpl] = await db.select().from(agreementTemplates).limit(1);
    const [l] = await db.insert(listings).values({ hostId: "h1", status: "approved", title: "Room" }).returning();
    await db.insert(users).values({ id: "s1", name: "Sam Student", email: "s1@example.com", emailVerified: true });
    const [app] = await db.insert(applications).values({ listingId: l!.id, studentId: "s1", moveInOn: "2027-02-01", weeks: 17, message: "I would love to stay in this room please.", weeklyPriceCents: 20000, status: "accepted" }).returning();
    const [ag] = await db
      .insert(agreements)
      .values({ applicationId: app!.id, templateId: tpl!.id, listingId: l!.id, hostId: "h1", studentId: "s1", draftTemplate: true, status: "signed", startsOn: "2027-02-01", endsOn: "2027-06-01", weeklyRentCents: 20000, noticeWeeks: 2, body: "x", bodySha256: "0".repeat(64), expiresAt: now })
      .returning();
    const [b] = await db.insert(bookings).values({ agreementId: ag!.id, listingId: l!.id, hostId: "h1", studentId: "s1", startsOn: "2027-02-01", endsOn: "2027-06-01", weeks: 17, weeklyRentCents: 20000, plan: "weekly", payToken: "t".repeat(32) }).returning();
    let seq = 0;
    const mkInvoice = async (dueOn: string, n: string) => {
      seq++;
      const [c] = await db.insert(rentCharges).values({ bookingId: b!.id, seq, periodFrom: "2027-02-01", periodTo: "2027-02-08", weeks: 1, dueOn: "2027-02-01", amountCents: 20000 }).returning();
      const [e] = await db.insert(ledgerEntries).values({ hostId: "h1", kind: "management_fee", amountCents: 2600, description: "fee", occurredOn: "2027-02-20", stripeObjectId: `x:${n}` }).returning();
      return (await db.insert(feeInvoices).values({ hostId: "h1", bookingId: b!.id, chargeId: c!.id, ledgerEntryId: e!.id, amountCents: 2600, issuedOn: "2027-02-20", dueOn }).returning())[0]!;
    };
    const due = await mkInvoice("2027-03-06", "a");
    const later = await mkInvoice("2027-03-20", "b");

    let next: ChargeResult = { paymentIntentId: "pi_proc", status: "processing" };
    const { s, calls } = fakeStripe(() => next);
    expect(await autoChargeDueInvoices(db, s, now)).toMatchObject({ processing: 1 });
    next = { paymentIntentId: "pi_proc", status: "succeeded" };
    expect(await autoChargeDueInvoices(db, s, now)).toMatchObject({ paid: 1 });
    expect(calls).toEqual(["charge", "status"]);
    const [paid] = await db.select().from(feeInvoices).where(eq(feeInvoices.id, due.id));
    expect(paid).toMatchObject({ status: "paid", paidOn: "2027-03-10" });
    expect((await db.select().from(feeInvoices).where(eq(feeInvoices.id, later.id)))[0]!.status).toBe("unpaid");

    const late = new Date("2027-03-21T00:00:00Z");
    next = { paymentIntentId: null, status: "failed", reason: "card_declined" };
    expect(await autoChargeDueInvoices(db, s, late)).toMatchObject({ failed: 1 });
    expect(await autoChargeDueInvoices(db, s, new Date("2027-03-22T00:00:00Z"))).toMatchObject({ failed: 0, paid: 0 });
    next = { paymentIntentId: "pi_ok", status: "succeeded" };
    expect(await autoChargeDueInvoices(db, s, new Date("2027-03-25T00:00:00Z"))).toMatchObject({ paid: 1 });
  });
});
