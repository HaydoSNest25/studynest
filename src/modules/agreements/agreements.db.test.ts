import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { agreements, agreementSignatures, bookings, applications, hostBackgroundChecks, hostPayoutAccounts, hostProfiles, listings, profiles, userRoles, users } from "@/db/schema";
import { resetAndMigrate } from "../../../tests/db-setup";
import { approveTemplate, declineOffer, getAgreement, makeOffer, signAsStudent, withdrawOffer } from "./agreements";
import { sha256 } from "./render";

let db: Database;
let close: () => Promise<void>;
let room: number, flat: number;
const now = new Date("2027-01-10T00:00:00Z");
const meta = { ip: "203.0.113.5", userAgent: "Test browser" };
const offer = (applicationId: number, extra: Partial<Parameters<typeof makeOffer>[2]> = {}) =>
  makeOffer(db, "host1", { applicationId, startsOn: "2027-02-15", weeks: 30, noticeWeeks: 2, typedName: "Harper Host", consent: "on", ...extra }, meta, now);

async function application(listingId: number, studentId = "stu") {
  // One open application per room: close earlier test ones first.
  await db.update(applications).set({ status: "withdrawn" }).where(eq(applications.studentId, studentId));
  const [a] = await db
    .insert(applications)
    .values({ listingId, studentId, moveInOn: "2027-02-15", weeks: 30, message: "I would love to stay in this room please.", weeklyPriceCents: 22000, status: "shortlisted" })
    .returning({ id: applications.id });
  return a!.id;
}

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  for (const [id, name, role] of [["host1", "Harper Host", "host"], ["stu", "Jordan Student", "student"], ["other", "Other Person", "student"], ["admin1", "Ada Admin", "admin"]] as const) {
    await db.insert(users).values({ id, name, email: `${id}@example.com`, emailVerified: true });
    await db.insert(userRoles).values({ userId: id, role });
  }
  await db.insert(profiles).values({ userId: "stu", givenName: "Jordan", familyName: "Student", phone: "0412345678" });
  await db.insert(hostProfiles).values({ userId: "host1", status: "approved", adultsInHome: 1 });
  await db.insert(hostBackgroundChecks).values({ hostId: "host1", subjectName: "Harper", subjectIsHost: true, provider: "manual", status: "clear", checkedOn: "2026-01-01", expiresOn: "2099-01-01" });
  await db.insert(hostPayoutAccounts).values({ userId: "host1", stripeAccountId: "acct_host1", chargesEnabled: true });
  const base = { hostId: "host1", status: "approved" as const, suburb: "Kooringal", town: "Wagga Wagga", postcode: "2650", streetAddress: "7 Hidden Lane", weeklyPriceCents: 22000, billsIncluded: true, houseRules: "Quiet after 10pm." };
  room = (await db.insert(listings).values({ ...base, accommodationType: "room_in_home", title: "Garden room" }).returning({ id: listings.id }))[0]!.id;
  flat = (await db.insert(listings).values({ ...base, accommodationType: "granny_flat", title: "Flat" }).returning({ id: listings.id }))[0]!.id;
});
afterAll(async () => close());

describe("making an offer", () => {
  it("checks the host's real name, the dates and payouts", async () => {
    await expect(offer(await application(flat))).rejects.toThrow(/information for new tenants/);
    const a = await application(room);
    await expect(offer(a, { bondDollars: 100 })).rejects.toThrow(/don't take a bond/);
    await expect(offer(a, { typedName: "Someone Else" })).rejects.toThrow(/Harper Host/);
    await expect(offer(a, { startsOn: "2027-01-01" })).rejects.toThrow(/from today/);
    await expect(offer(a, { weeks: 13 })).rejects.toThrow(/short-term rental registration number/);
    await db.update(hostPayoutAccounts).set({ chargesEnabled: false });
    await expect(offer(a)).rejects.toThrow(/setting up payouts/);
    await db.update(hostPayoutAccounts).set({ chargesEnabled: true });
  });

  it("freezes the agreement text, signs for the host and marks it draft", async () => {
    const a = await application(room);
    const { agreement } = await offer(a);
    expect(agreement).toMatchObject({ status: "offered", draftTemplate: true, endsOn: "2027-09-13", weeklyRentCents: 22000 });
    expect(agreement.body).toContain("7 Hidden Lane, Kooringal NSW 2650");
    expect(agreement.body).toContain("Student (lodger): Jordan Student");
    expect(agreement.body).toContain("Quiet after 10pm.");
    expect(sha256(agreement.body)).toBe(agreement.bodySha256);
    const sigs = await db.select().from(agreementSignatures).where(eq(agreementSignatures.agreementId, agreement.id));
    expect(sigs).toMatchObject([{ role: "host", typedName: "Harper Host", ipAddress: "203.0.113.5" }]);
    expect((await db.select().from(applications).where(eq(applications.id, a)))[0]!.status).toBe("offered");
    await expect(offer(a)).rejects.toThrow(/open application/);
  });
});

describe("the student signs", () => {
  it("only the same text, with their own name; then contact details are shared", async () => {
    const a = await application(room);
    const { agreement } = await offer(a);
    expect(await getAgreement(db, { id: "other", roles: ["student"] }, agreement.id, now)).toBeNull();
    const before = await getAgreement(db, { id: "host1", roles: ["host"] }, agreement.id, now);
    expect(before!.otherContact).toBeNull();

    const sign = { agreementId: agreement.id, typedName: "jordan student", consent: "on" as const, sha256: agreement.bodySha256 };
    await expect(signAsStudent(db, "stu", { ...sign, sha256: "0".repeat(64) }, meta, now)).rejects.toThrow(/changed/);
    await expect(signAsStudent(db, "stu", { ...sign, typedName: "Jordan" }, meta, now)).rejects.toThrow(/full name/);
    await signAsStudent(db, "stu", sign, meta, now);
    const after = await getAgreement(db, { id: "host1", roles: ["host"] }, agreement.id, now);
    // Contact details wait until the stay starts and the first rent is paid.
    expect(after).toMatchObject({ role: "host", intact: true, otherContact: null, contactsFrom: "2027-02-15" });
    await db.update(bookings).set({ status: "confirmed" }).where(eq(bookings.agreementId, agreement.id));
    const started = await getAgreement(db, { id: "host1", roles: ["host"] }, agreement.id, new Date("2027-02-15T01:00:00Z"));
    expect(started).toMatchObject({ otherContact: { phone: "0412345678" }, contactsFrom: null });
    expect(after!.agreement.status).toBe("signed");
    expect((await db.select().from(applications).where(eq(applications.id, a)))[0]!.status).toBe("accepted");
    await expect(signAsStudent(db, "stu", sign, meta, now)).rejects.toThrow(/closed/);
  });

  it("offers lapse after 7 days; withdrawn and declined offers close", async () => {
    const a1 = await application(room);
    const { agreement: lapsing } = await offer(a1);
    const later = new Date(now.getTime() + 8 * 86_400_000);
    await expect(signAsStudent(db, "stu", { agreementId: lapsing.id, typedName: "Jordan Student", consent: "on", sha256: lapsing.bodySha256 }, meta, later)).rejects.toThrow(/lapsed/);
    expect((await db.select().from(applications).where(eq(applications.id, a1)))[0]!.status).toBe("shortlisted");

    const { agreement: w } = await offer(a1);
    await withdrawOffer(db, "host1", w.id, now);
    expect((await db.select().from(agreements).where(eq(agreements.id, w.id)))[0]!.status).toBe("withdrawn");

    const { agreement: d } = await offer(a1);
    await declineOffer(db, "stu", d.id, now);
    expect((await db.select().from(applications).where(eq(applications.id, a1)))[0]!.status).toBe("withdrawn");
  });
});

describe("lawyer approval", () => {
  it("only an admin can mark the wording approved, and new offers then aren't drafts", async () => {
    await expect(approveTemplate(db, { id: "host1", roles: ["host"] }, { templateId: 1, note: "Smith Legal" })).rejects.toThrow(/admin/);
    await approveTemplate(db, { id: "admin1", roles: ["admin"] }, { templateId: 1, note: "Smith Legal, 12 Feb 2027" });
    const { agreement } = await offer(await application(room));
    expect(agreement.draftTemplate).toBe(false);
  });
});
