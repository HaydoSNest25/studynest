import { mkdtemp, readdir, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import {
  applications,
  bookings,
  deletionRequests,
  hostBackgroundChecks,
  hostPayoutAccounts,
  hostProfiles,
  listingPhotos,
  listings,
  profiles,
  sessions,
  studentProfiles,
  userRoles,
  users,
} from "@/db/schema";
import { localDisk, type PhotoStore } from "@/modules/photos/store";
import { makeOffer, signAsStudent } from "@/modules/agreements/agreements";
import { resetAndMigrate } from "../../../tests/db-setup";
import { cancelDeletion, completeDeletion, deletionBlockers, openDeletionRequests, refuseDeletion, requestDeletion } from "./deletion";

let db: Database;
let close: () => Promise<void>;
let dir: string;
let store: PhotoStore;
let room: number;
let spare: number;
const staff = { id: "staff1", roles: ["staff"] as const };
const now = new Date("2027-01-10T00:00:00Z");
const meta = { ip: null, userAgent: null };
const files = async () => (await readdir(dir, { recursive: true })).filter((f) => f.endsWith(".jpg"));

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  dir = await mkdtemp(path.join(tmpdir(), "deletion-"));
  store = localDisk(dir);
  for (const [id, name, role] of [["host1", "Harper Host", "host"], ["stu", "Jordan Student", "student"], ["lone", "Lee Lone", "student"], ["staff1", "Sam Staff", "staff"]] as const) {
    await db.insert(users).values({ id, name, email: `${id}@example.com`, emailVerified: true });
    await db.insert(userRoles).values({ userId: id, role });
  }
  await db.insert(profiles).values([{ userId: "stu", givenName: "Jordan", familyName: "Student" }, { userId: "lone", givenName: "Lee", familyName: "Lone" }]);
  await mkdir(path.join(dir, "students"), { recursive: true });
  await writeFile(path.join(dir, "students", "lone.jpg"), "x");
  await db.insert(studentProfiles).values({ userId: "lone", photoKey: "students/lone.jpg" });
  await db.insert(sessions).values({ id: "s1", userId: "lone", token: "tok-lone", expiresAt: new Date("2099-01-01") });
  await db.insert(hostProfiles).values({ userId: "host1", status: "approved", adultsInHome: 1 });
  await db.insert(hostBackgroundChecks).values({ hostId: "host1", subjectName: "Harper", subjectIsHost: true, provider: "manual", status: "clear", checkedOn: "2026-01-01", expiresOn: "2099-01-01" });
  await db.insert(hostPayoutAccounts).values({ userId: "host1", stripeAccountId: "acct_host1", chargesEnabled: true });
  const base = { hostId: "host1", accommodationType: "room_in_home" as const, suburb: "Kooringal", town: "Wagga Wagga", postcode: "2650", weeklyPriceCents: 20000, billsIncluded: true };
  room = (await db.insert(listings).values({ ...base, status: "approved", title: "Garden room", streetAddress: "7 Hidden Lane" }).returning({ id: listings.id }))[0]!.id;
  spare = (await db.insert(listings).values({ ...base, status: "draft", title: "Spare room" }).returning({ id: listings.id }))[0]!.id;
  await mkdir(path.join(dir, "listings"), { recursive: true });
  await writeFile(path.join(dir, "listings", "a.jpg"), "x");
  await db.insert(listingPhotos).values({ listingId: room, storageKey: "listings/a.jpg", contentType: "image/jpeg", bytes: 1, position: 0, width: 800, height: 600 });
  const [a] = await db
    .insert(applications)
    .values({ listingId: room, studentId: "stu", moveInOn: "2027-02-15", weeks: 20, message: "I would love to stay in this room please.", weeklyPriceCents: 20000, status: "shortlisted" })
    .returning({ id: applications.id });
  const { agreement } = await makeOffer(db, "host1", { applicationId: a!.id, startsOn: "2027-02-15", weeks: 20, noticeWeeks: 2, typedName: "Harper Host", consent: "on" }, meta, now);
  await signAsStudent(db, "stu", { agreementId: agreement.id, typedName: "Jordan Student", consent: "on", sha256: agreement.bodySha256 }, meta, now);
});
afterAll(async () => {
  await close();
  await rm(dir, { recursive: true, force: true });
});

describe("account deletion (D-034)", () => {
  it("a person asks, can cancel, and only one request is open at a time", async () => {
    await requestDeletion(db, "lone", "Found somewhere else", now);
    await expect(requestDeletion(db, "lone", "", now)).rejects.toThrow(/already asked/);
    await cancelDeletion(db, "lone", now);
    await expect(cancelDeletion(db, "lone", now)).rejects.toThrow(/no deletion request/);
    await requestDeletion(db, "lone", "", now);
    expect((await openDeletionRequests(db)).map((r) => r.r.userId)).toEqual(["lone"]);
  });

  it("staff delete an account with no history: personal details, sign-ins and files go", async () => {
    const [req] = await openDeletionRequests(db);
    await expect(completeDeletion(db, store, { id: "x", roles: ["student"] }, req!.r.id, now)).rejects.toThrow(/Only the team/);
    const out = await completeDeletion(db, store, staff, req!.r.id, now);
    expect(out).toMatchObject({ email: "lone@example.com", name: "Lee Lone", files: 1 });
    const [u] = await db.select().from(users).where(eq(users.id, "lone"));
    expect(u).toMatchObject({ name: "Deleted user", status: "closed", email: "deleted-lone@deleted.invalid" });
    expect(await db.select().from(profiles).where(eq(profiles.userId, "lone"))).toHaveLength(0);
    expect(await db.select().from(sessions).where(eq(sessions.userId, "lone"))).toHaveLength(0);
    expect(await db.select().from(studentProfiles).where(eq(studentProfiles.userId, "lone"))).toHaveLength(0);
    const [r] = await db.select().from(deletionRequests).where(eq(deletionRequests.id, req!.r.id));
    expect(r).toMatchObject({ status: "completed", decidedBy: "staff1" });
    expect(await files()).toEqual(["listings/a.jpg"]);
  });

  it("an open booking blocks deletion; once it ends, records stay with the name removed", async () => {
    expect(await deletionBlockers(db, "host1")).toEqual([expect.stringMatching(/1 booking is still open/)]);
    expect(await deletionBlockers(db, "staff1")).toEqual([expect.stringMatching(/staff account/)]);
    const req = await requestDeletion(db, "host1", "", now);
    await expect(completeDeletion(db, store, staff, req.id, now)).rejects.toThrow(/still open/);
    await db.update(bookings).set({ status: "completed" }).where(eq(bookings.hostId, "host1"));
    await completeDeletion(db, store, staff, req.id, now);
    const kept = await db.select().from(listings).where(eq(listings.hostId, "host1"));
    expect(kept.map((l) => [l.id, l.status, l.streetAddress])).toEqual([[room, "archived", null]]);
    expect(kept.some((l) => l.id === spare)).toBe(false);
    expect(await db.select().from(bookings).where(eq(bookings.hostId, "host1"))).toHaveLength(1);
    expect(await db.select().from(hostProfiles).where(eq(hostProfiles.userId, "host1"))).toHaveLength(0);
    expect(await files()).toEqual([]);
  });

  it("staff can say why they can't delete yet", async () => {
    const req = await requestDeletion(db, "stu", "", now);
    await expect(refuseDeletion(db, staff, req.id, "no")).rejects.toThrow(/Explain why/);
    const r = await refuseDeletion(db, staff, req.id, "There is an open dispute about your last stay.", now);
    expect(r.status).toBe("refused");
  });
});
