import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { auditLog, hostProfiles, listingPhotos, listings, platformSettings, users } from "@/db/schema";
import { manualCheckSchema, recordManualCheck } from "@/modules/background-checks/background-checks";
import { resetAndMigrate } from "../../../tests/db-setup";
import { autoApprovalChecks, finishSpotCheck, SCAM_WORDS, spotCheckRequestChanges, tryAutoApprove } from "./auto-approve";

let db: Database;
let close: () => Promise<void>;

const good = {
  accommodationType: "room_in_home" as const,
  title: "Quiet room near the hospital",
  description: "A bright, quiet furnished room with a desk, five minutes' drive from Wagga Base Hospital and close to buses.",
  streetAddress: "12 Example Street",
  suburb: "Turvey Park",
  town: "Wagga Wagga",
  postcode: "2650",
  studentPlaces: 1,
  weeklyPriceCents: 25000,
  minWeeks: 20,
  latitude: -35.1,
  longitude: 147.4,
};

let photo = 0;
async function addRoom(hostId: string, extra: Partial<typeof listings.$inferInsert> = {}, photos = 3, sha?: string) {
  const [row] = await db.insert(listings).values({ hostId, status: "submitted", submittedAt: new Date(), ...good, ...extra }).returning({ id: listings.id });
  for (let i = 0; i < photos; i++) {
    photo++;
    await db.insert(listingPhotos).values({ listingId: row!.id, storageKey: `t/${photo}.jpg`, contentType: "image/jpeg", bytes: 10, width: 800, height: 600, sha256: sha && i === 0 ? sha : `sha-${photo}` });
  }
  return row!.id;
}

async function makeTrustedHost(id: string) {
  await db.insert(users).values({ id, name: id, email: `${id}@example.com`, emailVerified: true, createdAt: new Date(Date.now() - 60 * 86400000) });
  await db.insert(hostProfiles).values({ userId: id, status: "approved", town: "Wagga Wagga", adultsInHome: 1 });
  const today = new Date().toISOString().slice(0, 10);
  await recordManualCheck(db, { id: "staff1", roles: ["staff"] }, id, manualCheckSchema.parse({ subjectName: id, subjectIsHost: "yes", checkedOn: today, outcome: "clear" }));
  // An earlier room a person already approved.
  await addRoom(id, { status: "approved", reviewedBy: "staff1", streetAddress: `1 ${id} Road`, description: `${good.description} (${id} first room)` });
}

const reasons = async (id: number) => (await autoApprovalChecks(db, id)).reasons;

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  await db.insert(users).values({ id: "staff1", name: "Staff One", email: "staff1@example.com", emailVerified: true });
  await makeTrustedHost("ann");
  await makeTrustedHost("bob");
});
afterAll(async () => close());

describe("auto-approval of rooms", () => {
  it("approves a clean room from a trusted host, logs it, and spot-checks when picked", async () => {
    const id = await addRoom("ann", { streetAddress: "2 Clean Street" });
    expect(await reasons(id)).toEqual([]);
    const r = await tryAutoApprove(db, id, new Date(), 0.05); // 5 < 10% -> spot check
    expect(r).toMatchObject({ approved: true, spotCheck: true, email: "ann@example.com" });
    const [l] = await db.select().from(listings).where(eq(listings.id, id));
    expect(l).toMatchObject({ status: "approved", spotCheckPending: true, reviewedBy: null });
    expect(l!.autoApprovedAt).toBeInstanceOf(Date);
    const log = await db.select({ a: auditLog.action }).from(auditLog).where(eq(auditLog.entityId, String(id)));
    expect(log.map((x) => x.a)).toContain("listing.auto_approved");
    await finishSpotCheck(db, id, "staff1");
    expect((await db.select().from(listings).where(eq(listings.id, id)))[0]!.spotCheckPending).toBe(false);
  });

  it("is skipped entirely when switched off", async () => {
    const id = await addRoom("ann", { streetAddress: "3 Clean Street" });
    await db.insert(platformSettings).values({ key: "auto_approve_rooms", value: 0, effectiveFrom: new Date(Date.now() - 1000), reason: "test" });
    expect(await tryAutoApprove(db, id, new Date(), 0.9)).toEqual({ approved: false });
    await db.insert(platformSettings).values({ key: "auto_approve_rooms", value: 1, effectiveFrom: new Date(Date.now() - 500), reason: "test" });
    expect(await tryAutoApprove(db, id, new Date(), 0.9)).toMatchObject({ approved: true, spotCheck: false });
  });

  it("sends a host's first room to a person", async () => {
    await db.insert(users).values({ id: "new1", name: "new1", email: "new1@example.com", emailVerified: true, createdAt: new Date(Date.now() - 60 * 86400000) });
    await db.insert(hostProfiles).values({ userId: "new1", status: "approved", town: "Wagga Wagga", adultsInHome: 1 });
    const id = await addRoom("new1", { streetAddress: "9 First Street", description: "A new host's room with a big window, a desk and a wardrobe, a short walk from the shops and buses." });
    expect(await reasons(id)).toEqual(expect.arrayContaining([expect.stringMatching(/first room/), expect.stringMatching(/police check/i)]));
    expect(await tryAutoApprove(db, id)).toEqual({ approved: false });
  });

  it("catches scam wording, contact details and too few photos", async () => {
    const id = await addRoom("ann", { streetAddress: "4 A Street", description: `${good.description} I'm overseas so keys will be posted once you pay. Text 0412 345 678.` }, 2);
    const r = await reasons(id);
    expect(r).toEqual(expect.arrayContaining([expect.stringMatching(/scams/), expect.stringMatching(/contact details/), expect.stringMatching(/fewer than 3 photos/)]));
    expect(SCAM_WORDS.test("Please pay by gift card")).toBe(true);
    expect(SCAM_WORDS.test("Close to the bus and shops")).toBe(false);
  });

  it("catches copies of another host's text, address or photos", async () => {
    await addRoom("bob", { status: "approved", reviewedBy: "staff1", streetAddress: "77 Copy Road", description: "Lovely sunny room with garden views, a big desk, fast internet and a short walk to the university bus stop." }, 3, "shared-sha");
    const id = await addRoom("ann", { streetAddress: "77 copy rd.", postcode: "2650", description: "Lovely sunny room with garden views, a big  desk, fast internet and a short walk to the university bus stop." }, 3, "shared-sha");
    const r = await reasons(id);
    expect(r).toEqual(expect.arrayContaining([expect.stringMatching(/word for word/), expect.stringMatching(/same as one on another host/)]));
  });

  it("catches odd prices, short stays without a rental number, and a missing map location", async () => {
    for (const [i, cents] of [26000, 24000, 25500].entries()) await addRoom("bob", { status: "approved", reviewedBy: "staff1", streetAddress: `${i + 20} Price Street`, weeklyPriceCents: cents, description: `Bob room ${i} with a desk, wardrobe and fast internet, close to the shops, buses and the university campus.` });
    const id = await addRoom("ann", { streetAddress: "5 Cheap Street", weeklyPriceCents: 6000, minWeeks: 4, latitude: null, longitude: null });
    const r = await reasons(id);
    expect(r).toEqual(expect.arrayContaining([expect.stringMatching(/price/), expect.stringMatching(/short-term rental registration number/), expect.stringMatching(/map/)]));
  });

  it("sends rooms back to a person after staff asked for changes or the host has open reports", async () => {
    const id = await addRoom("ann", { streetAddress: "6 Again Street" });
    await db.insert(auditLog).values({ actorUserId: "staff1", action: "listing.changes_requested", entityType: "listing", entityId: String(id) });
    expect(await reasons(id)).toEqual(expect.arrayContaining([expect.stringMatching(/asked for changes/)]));
  });

  it("lets a spot check take a room off search and back to the host", async () => {
    const id = await addRoom("ann", { streetAddress: "8 Spot Street" });
    expect(await reasons(id)).toEqual([]);
    await tryAutoApprove(db, id, new Date(), 0);
    const r = await spotCheckRequestChanges(db, id, "staff1", "Please add a photo of the bathroom.");
    expect(r).toMatchObject({ email: "ann@example.com" });
    const [l] = await db.select().from(listings).where(eq(listings.id, id));
    expect(l).toMatchObject({ status: "changes_requested", spotCheckPending: false, reviewNote: "Please add a photo of the bathroom." });
    await db.execute(sql`select 1`);
  });
});
