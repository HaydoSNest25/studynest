import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { applications, bookings, hostBackgroundChecks, hostPayoutAccounts, hostProfiles, listings, profiles, userRoles, users } from "@/db/schema";
import { resetAndMigrate } from "../../../tests/db-setup";
import { makeOffer, signAsStudent } from "@/modules/agreements/agreements";
import { createRequest, listForStaff, openCountForHost, requestsForBooking, responseTimes, updateRequest } from "./maintenance";

let db: Database;
let close: () => Promise<void>;
let room: number;
const now = new Date("2027-01-10T00:00:00Z");
const meta = { ip: null, userAgent: null };

async function book(weeks: number, startsOn = "2027-02-15") {
  await db.update(applications).set({ status: "withdrawn" }).where(eq(applications.studentId, "stu"));
  const [a] = await db
    .insert(applications)
    .values({ listingId: room, studentId: "stu", moveInOn: startsOn, weeks, message: "I would love to stay in this room please.", weeklyPriceCents: 20000, status: "shortlisted" })
    .returning({ id: applications.id });
  const { agreement } = await makeOffer(db, "host1", { applicationId: a!.id, startsOn, weeks, noticeWeeks: 2, typedName: "Harper Host", consent: "on" }, meta, now);
  return (await signAsStudent(db, "stu", { agreementId: agreement.id, typedName: "Jordan Student", consent: "on", sha256: agreement.bodySha256 }, meta, now)).bookingId;
}
const confirm = (id: number) => db.update(bookings).set({ status: "confirmed" }).where(eq(bookings.id, id));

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

describe("maintenance requests (D-049)", () => {
  it("students log repairs on a confirmed stay; only the host moves them forward", async () => {
    const id = await book(20);
    const input = { bookingId: id, category: "plumbing" as const, urgency: "urgent" as const, description: "The shower drain is blocked and water pools." };
    await expect(createRequest(db, "stu", input, now)).rejects.toThrow(/confirmed stay/);
    await confirm(id);
    await expect(createRequest(db, "other", input, now)).rejects.toThrow(/isn't there/);
    await expect(createRequest(db, "host1", input, now)).rejects.toThrow(/isn't there/);
    const r = await createRequest(db, "stu", input, now);
    expect(r).toMatchObject({ status: "open", hostId: "host1", studentId: "stu" });
    expect(await openCountForHost(db, "host1")).toBe(1);

    await expect(updateRequest(db, "stu", { requestId: r.id, status: "resolved" }, now)).rejects.toThrow(/isn't there/);
    await expect(updateRequest(db, "staff1", { requestId: r.id, status: "resolved" }, now)).rejects.toThrow(/isn't there/);
    const seen = await updateRequest(db, "host1", { requestId: r.id, status: "in_progress", note: "Plumber booked for Tuesday." }, new Date("2027-01-11T00:00:00Z"));
    expect(seen).toMatchObject({ status: "in_progress", hostNote: "Plumber booked for Tuesday." });
    expect(responseTimes(seen).toRespond).toBe(1);
    await expect(updateRequest(db, "host1", { requestId: r.id, status: "acknowledged" }, now)).rejects.toThrow(/move forward/);
    const fixed = await updateRequest(db, "host1", { requestId: r.id, status: "resolved" }, new Date("2027-01-13T00:00:00Z"));
    expect(fixed.hostNote).toBe("Plumber booked for Tuesday.");
    expect(responseTimes(fixed)).toEqual({ toRespond: 1, toFix: 3 });
    await expect(updateRequest(db, "host1", { requestId: r.id, status: "resolved" }, now)).rejects.toThrow(/already marked fixed/);
    expect(await openCountForHost(db, "host1")).toBe(0);
  });

  it("each side and staff can see them; staff list filters by status", async () => {
    const [b] = await db.select({ id: bookings.id }).from(bookings).where(eq(bookings.status, "confirmed"));
    expect(await requestsForBooking(db, { id: "stu", roles: ["student"] }, b!.id)).toHaveLength(1);
    expect(await requestsForBooking(db, { id: "host1", roles: ["host"] }, b!.id)).toHaveLength(1);
    expect(await requestsForBooking(db, { id: "other", roles: ["student"] }, b!.id)).toHaveLength(0);
    expect(await requestsForBooking(db, { id: "staff1", roles: ["staff"] }, b!.id)).toHaveLength(1);
    expect(await listForStaff(db, { status: "resolved" })).toHaveLength(1);
    expect(await listForStaff(db, { status: "open" })).toHaveLength(0);
  });
});
