// D-075: tenancies (granny flats), occupancy agreements (organisations) and bonds.
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { applications, bookingBonds, bookings, hostBackgroundChecks, hostPayoutAccounts, hostProfiles, listings, profiles, rentCharges, userRoles, users } from "@/db/schema";
import { resetAndMigrate } from "../../../tests/db-setup";
import { bondsNeedingAttention, recordBondLodged, recordBondPaid, recordBondReleased } from "@/modules/bookings/bonds";
import { saveOrganisationTerms } from "@/modules/hosts/organisation-terms";
import { makeOffer, signAsStudent } from "./agreements";

let db: Database;
let close: () => Promise<void>;
let flat: number, nt: number, residence: number;
const now = new Date("2027-01-10T00:00:00Z");
const meta = { ip: "203.0.113.5", userAgent: "Test browser" };
const host = { id: "host1", roles: ["host"] as const };
const student = { id: "stu", roles: ["student"] as const };
const staff = { id: "staff1", roles: ["staff"] as const };

async function application(listingId: number, weeks = 10) {
  await db.update(applications).set({ status: "withdrawn" }).where(eq(applications.studentId, "stu"));
  const [a] = await db
    .insert(applications)
    .values({ listingId, studentId: "stu", moveInOn: "2027-02-15", weeks, message: "I would love to stay in this place please.", weeklyPriceCents: 30000, status: "shortlisted" })
    .returning({ id: applications.id });
  return a!.id;
}

async function signed(listingId: number, hostId: string, typedName: string, extra: { bondDollars?: number; infoGiven?: "on" } = {}) {
  const a = await application(listingId);
  const { agreement } = await makeOffer(db, hostId, { applicationId: a, startsOn: "2027-02-15", weeks: 10, noticeWeeks: 2, typedName, consent: "on", ...extra }, meta, now);
  const out = await signAsStudent(db, "stu", { agreementId: agreement.id, typedName: "Jordan Student", consent: "on", sha256: agreement.bodySha256 }, meta, now);
  return { agreement, bookingId: out.bookingId };
}

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  for (const [id, name, role] of [["host1", "Harper Host", "host"], ["org1", "Olive Org", "host"], ["stu", "Jordan Student", "student"], ["staff1", "Sam Staff", "staff"]] as const) {
    await db.insert(users).values({ id, name, email: `${id}@example.com`, emailVerified: true });
    await db.insert(userRoles).values({ userId: id, role });
  }
  await db.insert(profiles).values({ userId: "stu", givenName: "Jordan", familyName: "Student" });
  await db.insert(hostProfiles).values([
    { userId: "host1", status: "approved", adultsInHome: 1 },
    { userId: "org1", status: "approved", kind: "student_accommodation", organisationName: "Uni Lodge" },
  ]);
  for (const id of ["host1", "org1"]) {
    await db.insert(hostBackgroundChecks).values({ hostId: id, subjectName: "Host", subjectIsHost: true, provider: "manual", status: "clear", checkedOn: "2026-01-01", expiresOn: "2099-01-01" });
    await db.insert(hostPayoutAccounts).values({ userId: id, stripeAccountId: `acct_${id}`, chargesEnabled: true });
  }
  const base = { status: "approved" as const, suburb: "Kooringal", town: "Wagga Wagga", postcode: "2650", streetAddress: "7 Hidden Lane", weeklyPriceCents: 30000, billsIncluded: false };
  flat = (await db.insert(listings).values({ ...base, hostId: "host1", accommodationType: "granny_flat", title: "Garden flat" }).returning({ id: listings.id }))[0]!.id;
  nt = (await db.insert(listings).values({ ...base, hostId: "host1", accommodationType: "self_contained", title: "Darwin studio", suburb: "Nightcliff", town: "Darwin", postcode: "0810" }).returning({ id: listings.id }))[0]!.id;
  residence = (await db.insert(listings).values({ ...base, hostId: "org1", accommodationType: "student_residence", title: "Studio in Uni Lodge" }).returning({ id: listings.id }))[0]!.id;
});
afterAll(async () => close());

describe("granny flat tenancies", () => {
  it("need the information-statement promise and a bond within 4 weeks' rent", async () => {
    const a = await application(flat);
    const o = { applicationId: a, startsOn: "2027-02-15", weeks: 10, noticeWeeks: 2, typedName: "Harper Host", consent: "on" as const };
    await expect(makeOffer(db, "host1", o, meta, now)).rejects.toThrow(/information for new tenants/);
    await expect(makeOffer(db, "host1", { ...o, infoGiven: "on", bondDollars: 1201 }, meta, now)).rejects.toThrow(/up to 4 weeks' rent \(\$1,200\.00\)/);
  });

  it("use the state's tenancy wording, are paid weekly even when short, and record the bond", async () => {
    const { agreement, bookingId } = await signed(flat, "host1", "Harper Host", { infoGiven: "on", bondDollars: 1200 });
    expect(agreement.body).toContain("RESIDENTIAL TENANCY AGREEMENT");
    expect(agreement.body).toContain("NSW standard form residential tenancy agreement");
    expect(agreement.body).toContain("NSW Fair Trading (Rental Bonds Online)");
    expect(agreement.body).toContain("The bond is $1,200.00");
    expect(agreement.bondCents).toBe(120000);
    const [b] = await db.select().from(bookings).where(eq(bookings.id, bookingId));
    expect(b!.plan).toBe("weekly");
    expect(await db.select().from(rentCharges).where(eq(rentCharges.bookingId, bookingId))).toHaveLength(10);
    const [bond] = await db.select().from(bookingBonds).where(eq(bookingBonds.bookingId, bookingId));
    expect(bond).toMatchObject({ kind: "tenancy", state: "NSW", amountCents: 120000, status: "awaiting_payment" });
  });

  it("tracks a bond paid to the host until it's lodged and paid back", async () => {
    const [{ bookingId }] = await db.select({ bookingId: bookingBonds.bookingId }).from(bookingBonds).where(eq(bookingBonds.state, "NSW"));
    await expect(recordBondPaid(db, student, { bookingId, paidOn: "2027-01-09", paidTo: "authority", lodgementRef: null }, now)).rejects.toThrow(/bond number/);
    await recordBondPaid(db, student, { bookingId, paidOn: "2027-01-09", paidTo: "host", lodgementRef: null }, now);
    let [bond] = await db.select().from(bookingBonds).where(eq(bookingBonds.bookingId, bookingId));
    expect(bond).toMatchObject({ status: "paid_to_host", lodgeBy: "2027-01-23" });
    expect(await bondsNeedingAttention(db, new Date("2027-01-25T00:00:00Z"))).toHaveLength(1);
    await expect(recordBondLodged(db, student, { bookingId, lodgedOn: "2027-01-10", lodgementRef: "RBO-123456" }, now)).rejects.toThrow(/Only the host/);
    await recordBondLodged(db, host, { bookingId, lodgedOn: "2027-01-10", lodgementRef: "RBO-123456" }, now);
    expect(await bondsNeedingAttention(db, new Date("2027-01-25T00:00:00Z"))).toHaveLength(0);
    await expect(recordBondReleased(db, student, { bookingId, releasedOn: "2027-01-10", toStudentDollars: 1200, note: null }, now)).rejects.toThrow(/host or the StudyNest team/);
    await expect(recordBondReleased(db, host, { bookingId, releasedOn: "2027-01-10", toStudentDollars: 1000, note: null }, now)).rejects.toThrow(/why part/);
    await recordBondReleased(db, staff, { bookingId, releasedOn: "2027-01-10", toStudentDollars: 1000, note: "Agreed cleaning cost" }, now);
    [bond] = await db.select().from(bookingBonds).where(eq(bookingBonds.bookingId, bookingId));
    expect(bond).toMatchObject({ status: "released", toStudentCents: 100000, toHostCents: 20000 });
  });

  it("in the NT the host holds the security deposit", async () => {
    const { agreement, bookingId } = await signed(nt, "host1", "Harper Host", { infoGiven: "on", bondDollars: 600 });
    expect(agreement.body).toContain("Northern Territory");
    expect(agreement.body).toContain("pays it to the landlord");
    await expect(recordBondPaid(db, student, { bookingId, paidOn: "2027-01-09", paidTo: "authority", lodgementRef: "X12345" }, now)).rejects.toThrow(/landlord holds the money/);
    await recordBondPaid(db, host, { bookingId, paidOn: "2027-01-09", paidTo: "host", lodgementRef: null }, now);
    const [bond] = await db.select().from(bookingBonds).where(eq(bookingBonds.bookingId, bookingId));
    expect(bond!.status).toBe("held_by_host");
  });
});

describe("occupancy agreements for organisations", () => {
  it("use StudyNest's draft terms, or the organisation's own, with a deposit of up to 2 weeks", async () => {
    const a = await application(residence);
    await expect(makeOffer(db, "org1", { applicationId: a, startsOn: "2027-02-15", weeks: 10, noticeWeeks: 2, typedName: "Olive Org", consent: "on", bondDollars: 601 }, meta, now)).rejects.toThrow(/2 weeks' fee/);
    await expect(saveOrganisationTerms(db, "host1", { body: "x".repeat(200) })).rejects.toThrow(/Only organisations/);
    const first = await signed(residence, "org1", "Olive Org");
    expect(first.agreement.body).toContain("OCCUPANCY AGREEMENT");
    expect(first.agreement.body).toContain("give at least 4 weeks' written notice before increasing fees");
    expect(await db.select().from(bookingBonds).where(eq(bookingBonds.bookingId, first.bookingId))).toHaveLength(0);
    const own = `Uni Lodge resident handbook terms. ${"Residents agree to the Uni Lodge community standards. ".repeat(5)}`;
    await saveOrganisationTerms(db, "org1", { body: own });
    const second = await signed(residence, "org1", "Olive Org", { bondDollars: 600 });
    expect(second.agreement.body).toContain("These are the provider's own terms (version 1)");
    expect(second.agreement.body).toContain("Uni Lodge community standards");
    const [bond] = await db.select().from(bookingBonds).where(eq(bookingBonds.bookingId, second.bookingId));
    expect(bond).toMatchObject({ kind: "occupancy", amountCents: 60000 });
  });
});
