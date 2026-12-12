import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { applications, bookings, hostBackgroundChecks, hostPayoutAccounts, hostProfiles, listings, profiles, rentCharges, userRoles, users } from "@/db/schema";
import { refundAfterEarlyEnd } from "@/modules/bookings/refunds";
import { resetAndMigrate } from "../../../tests/db-setup";
import { makeOffer, signAsStudent } from "@/modules/agreements/agreements";
import { declineReference, referenceByShareCode, referencesForStudent, requestReference, setReferenceHidden, setReferenceSharing, writeReference } from "./references";
import { cancelUnpaid, earliestNoticeEnd, finishStays, giveNotice, hideReview, issuesForBooking, raiseIssue, resolveIssue, reviewsAboutStudent, reviewsForListing, writeReview } from "./stays";

let db: Database;
let close: () => Promise<void>;
let room: number;
const now = new Date("2027-01-10T00:00:00Z");
const meta = { ip: null, userAgent: null };
const at = (iso: string) => new Date(`${iso}T02:00:00Z`);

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

describe("ending a stay early", () => {
  it("needs the agreement's notice, ends on a rent week and cancels later rent", async () => {
    const id = await book(20);
    const [b] = await db.select().from(bookings).where(eq(bookings.id, id));
    expect(earliestNoticeEnd(b!, 2, "2027-03-01")).toBe("2027-03-15");
    const input = { bookingId: id, endsOn: "2027-03-15", confirm: "on" as const };
    await expect(giveNotice(db, "stu", input, at("2027-03-01"))).rejects.toThrow(/confirmed stay/);
    await confirm(id);
    await expect(giveNotice(db, "other", input, at("2027-03-01"))).rejects.toThrow(/isn't there/);
    await expect(giveNotice(db, "stu", { ...input, endsOn: "2027-03-10" }, at("2027-03-01"))).rejects.toThrow(/2 weeks' notice/);
    const { booking, otherId } = await giveNotice(db, "stu", { ...input, endsOn: "2027-03-17" }, at("2027-03-01"));
    expect(otherId).toBe("host1");
    expect(booking).toMatchObject({ endsOn: "2027-03-22", weeks: 5, originalEndsOn: "2027-07-05", noticeBy: "student" });
    const due = await db.select().from(rentCharges).where(eq(rentCharges.bookingId, id));
    expect(due.filter((c) => c.status === "due")).toHaveLength(5);
    expect(due.filter((c) => c.status === "cancelled")).toHaveLength(15);
    await expect(giveNotice(db, "host1", input, at("2027-03-01"))).rejects.toThrow(/already been given/);
  });

  it("short stays end early with unused weeks refunded (D-072); unpaid bookings can be cancelled", async () => {
    const short = await book(6);
    await confirm(short);
    await db.update(rentCharges).set({ status: "paid", paidAt: now, paymentIntentId: `pi_short${short}`, feeCents: 15600, method: "card" }).where(eq(rentCharges.bookingId, short));
    await expect(giveNotice(db, "stu", { bookingId: short, endsOn: "2027-03-15", confirm: "on" }, at("2027-02-01"))).rejects.toThrow(/Cancel Booking/);
    const { booking } = await giveNotice(db, "stu", { bookingId: short, endsOn: "2027-03-15", confirm: "on" }, at("2027-02-20"));
    expect(booking.endsOn).toBe("2027-03-15");
    const refunds = await refundAfterEarlyEnd(db, "stu", short, at("2027-02-20"));
    expect(refunds.reduce((s, r) => s + r.amountCents, 0)).toBe(40000);
    expect(await refundAfterEarlyEnd(db, "stu", short, at("2027-02-20"))).toEqual([]);
    const id = await book(20);
    expect(await cancelUnpaid(db, "host1", id)).toEqual({ otherId: "stu" });
    expect((await db.select().from(bookings).where(eq(bookings.id, id)))[0]!.status).toBe("cancelled");
    expect((await db.select().from(rentCharges).where(eq(rentCharges.bookingId, id))).every((c) => c.status === "cancelled")).toBe(true);
    await expect(cancelUnpaid(db, "stu", id)).rejects.toThrow(/nothing paid/);
  });
});

describe("reviews", () => {
  it("open after the stay, stay hidden until both are in or 14 days pass", async () => {
    const id = await book(6);
    await confirm(id);
    const review = { bookingId: id, rating: 5, body: "Lovely quiet home and a very kind host." };
    await expect(writeReview(db, "stu", review, at("2027-03-01"))).rejects.toThrow(/Reviews open/);
    await finishStays(db, at("2027-03-29"));
    expect((await db.select().from(bookings).where(eq(bookings.id, id)))[0]!.status).toBe("completed");
    await expect(writeReview(db, "stu", { ...review, body: "Call me on 0412 345 678 anytime for a reference" }, at("2027-03-29"))).rejects.toThrow(/phone numbers/);
    await writeReview(db, "stu", review, at("2027-03-29"));
    await expect(writeReview(db, "stu", review, at("2027-03-29"))).rejects.toThrow(/already reviewed/);
    expect((await reviewsForListing(db, room, at("2027-03-30"))).count).toBe(0);
    expect((await reviewsForListing(db, room, at("2027-04-13"))).count).toBe(1);
    await writeReview(db, "host1", { bookingId: id, rating: 4, body: "Tidy, friendly and always paid on time." }, at("2027-03-30"));
    const listing = await reviewsForListing(db, room, at("2027-03-30"));
    expect(listing).toMatchObject({ count: 1, average: 5, rows: [{ name: "Jordan", rating: 5 }] });
    expect(await reviewsAboutStudent(db, "stu", at("2027-03-30"))).toMatchObject([{ rating: 4 }]);
    await expect(writeReview(db, "stu", { ...review, bookingId: id }, at("2027-06-01"))).rejects.toThrow();

    await expect(hideReview(db, { id: "other", roles: ["student"] }, { reviewId: listing.rows[0]!.id, reason: "Abusive language" })).rejects.toThrow(/team/);
    await hideReview(db, { id: "staff1", roles: ["staff"] }, { reviewId: listing.rows[0]!.id, reason: "Abusive language" });
    expect((await reviewsForListing(db, room, at("2027-03-30"))).count).toBe(0);
  });
});

describe("problems", () => {
  it("either side reports; staff resolve; each side sees only their own", async () => {
    const id = await book(20);
    await expect(raiseIssue(db, "other", { bookingId: id, category: "safety", description: "Something is not right at the house." })).rejects.toThrow(/isn't there/);
    const issue = await raiseIssue(db, "stu", { bookingId: id, category: "condition", description: "The heater in my room has stopped working." });
    expect(await issuesForBooking(db, { id: "host1", roles: ["host"] }, id)).toHaveLength(0);
    expect(await issuesForBooking(db, { id: "stu", roles: ["student"] }, id)).toHaveLength(1);
    await expect(resolveIssue(db, { id: "stu", roles: ["student"] }, { issueId: issue.id, resolution: "Fixed it myself" })).rejects.toThrow(/team/);
    await resolveIssue(db, { id: "staff1", roles: ["staff"] }, { issueId: issue.id, resolution: "Host replaced the heater." });
    expect((await issuesForBooking(db, { id: "staff1", roles: ["staff"] }, id))[0]).toMatchObject({ status: "resolved", resolution: "Host replaced the heater." });
  });
});

describe("messages between host and student", () => {
  it("refuse rent bidding, and stay screened until the stay starts", async () => {
    const { startEnquiry, sendMessage } = await import("@/modules/messaging/messaging");
    const stu = { id: "stu", roles: ["student"] as const };
    await expect(startEnquiry(db, stu, room, "I can pay $30 more a week than the listed rent", now)).rejects.toThrow(/rent bidding/);
    const { conversationId } = await startEnquiry(db, stu, room, "Hi, is it quiet? Call me 0412 345 678", now);
    const before = await sendMessage(db, { id: "host1", roles: ["host"] }, conversationId, "Yes, I'm at 7 Hidden Lane, it's a damn shit street though", now);
    expect(before.message.body).not.toContain("Hidden Lane");
    expect(before.message.body).toContain("****");
    const id = await book(20, "2027-02-15");
    await confirm(id);
    const after = await sendMessage(db, { id: "host1", roles: ["host"] }, conversationId, "See you at 7 Hidden Lane, call 0498 111 222", at("2027-02-15"));
    expect(after.message).toMatchObject({ masked: false, body: "See you at 7 Hidden Lane, call 0498 111 222" });
  });
});

describe("detailed ratings and reference letters", () => {
  it("keeps aspect ratings per side and averages them on the listing", async () => {
    const id = await book(6, "2027-05-03");
    await confirm(id);
    await finishStays(db, at("2027-06-15"));
    const review = { bookingId: id, rating: 4, body: "Warm, quiet room and a helpful host overall." };
    const good = { aspect_accuracy: "5", aspect_cleanliness: "4", aspect_communication: "5", aspect_study: "4", aspect_value: "3" };
    await expect(writeReview(db, "stu", review, at("2027-06-15"), { ...good, aspect_value: "0" })).rejects.toThrow(/Value for money/);
    await writeReview(db, "stu", review, at("2027-06-15"), good);
    const listing = await reviewsForListing(db, room, at("2027-07-01"));
    expect(listing.aspects.find((a) => a.key === "accuracy")).toMatchObject({ average: 5, count: 1 });
  });

  it("student asks after the stay, host writes or declines, sharing and hiding work", async () => {
    const id = await book(6, "2027-08-02");
    await confirm(id);
    await expect(requestReference(db, "stu", id, at("2027-08-10"))).rejects.toThrow(/once your stay has ended/);
    await expect(requestReference(db, "other", id, at("2027-10-01"))).rejects.toThrow(/isn't there/);
    await requestReference(db, "stu", id, at("2027-10-01"));
    await expect(requestReference(db, "stu", id, at("2027-10-01"))).rejects.toThrow(/already asked/);
    const letter = "Jordan was a considerate, tidy lodger who paid on time and kept to the house rules.";
    await expect(writeReference(db, "stu", { bookingId: id, wouldHostAgain: "yes", letter })).rejects.toThrow(/no reference request/);
    await expect(writeReference(db, "host1", { bookingId: id, wouldHostAgain: "yes", letter: `${letter} Ring 0412 345 678.` })).rejects.toThrow(/phone numbers/);
    const done = await writeReference(db, "host1", { bookingId: id, wouldHostAgain: "yes", letter });
    expect(done.shareCode).toMatch(/^[A-Za-z0-9_-]{16}$/);
    await expect(declineReference(db, "host1", id)).rejects.toThrow(/already answered/);
    expect(await referencesForStudent(db, "stu")).toMatchObject([{ wouldHostAgain: true, town: "Wagga Wagga", hostFirstName: null }]);
    expect(await referenceByShareCode(db, done.shareCode!)).toMatchObject({ studentName: "Jordan Student", letter });
    expect(await referenceByShareCode(db, "not-a-real-code!")).toBeNull();

    await setReferenceSharing(db, "stu", done.id, false);
    expect(await referenceByShareCode(db, done.shareCode!)).toBeNull();
    await expect(setReferenceSharing(db, "other", done.id, true)).rejects.toThrow(/isn't there/);
    await setReferenceSharing(db, "stu", done.id, true);
    const [again] = await referencesForStudent(db, "stu");
    expect(again!.shareCode).not.toBe(done.shareCode);

    await setReferenceHidden(db, "staff1", done.id, true);
    expect(await referencesForStudent(db, "stu")).toHaveLength(0);
    expect(await referenceByShareCode(db, again!.shareCode!)).toBeNull();
    await setReferenceHidden(db, "staff1", done.id, false);
    expect(await referencesForStudent(db, "stu")).toHaveLength(1);
  });

  it("a host can decline", async () => {
    const id = await book(6, "2027-11-01");
    await confirm(id);
    await requestReference(db, "stu", id, at("2027-12-20"));
    await declineReference(db, "host1", id, at("2027-12-21"));
    await expect(requestReference(db, "stu", id, at("2027-12-22"))).rejects.toThrow(/chose not to/);
  });
});
