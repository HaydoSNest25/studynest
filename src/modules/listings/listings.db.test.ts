import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { auditLog, hostProfiles, listingPhotos, platformSettings, users } from "@/db/schema";
import { resetAndMigrate } from "../../../tests/db-setup";
import { manualCheckSchema, recordManualCheck } from "@/modules/background-checks/background-checks";
import {
  archiveListing,
  changeRoomLimit,
  createListing,
  dollarsToCents,
  getHostListing,
  getPlatformSetting,
  listListings,
  confirmListing,
  duplicateListing,
  ListingError,
  reconfirmState,
  reviewListing,
  saveListing,
  setListingPaused,
  submitListing,
} from "./listings";

let db: Database;
let close: () => Promise<void>;

const complete = {
  accommodationType: "room_in_home",
  title: "Quiet room near the hospital",
  description: "A bright, quiet furnished room with a desk, five minutes' drive from Wagga Base Hospital and close to buses.",
  streetAddress: "12 Example Street",
  suburb: "Turvey Park",
  town: "Wagga Wagga",
  postcode: "2650",
  studentPlaces: "1",
  weeklyPrice: "$250",
  billsIncluded: "yes",
  furnishing: "furnished",
  bathroom: "shared",
  kitchen: "shared",
  laundry: "yes",
  internet: "yes",
  parking: "street",
  availableFrom: "2027-02-01",
  minWeeks: "4",
  maxWeeks: "52",
  petsAllowed: "no",
  smokingAllowed: "no",
};

async function makeHost(id: string, status: "approved" | "submitted" = "approved") {
  await db.insert(users).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });
  await db.insert(hostProfiles).values({ userId: id, status, town: "Wagga Wagga", suburb: "Kooringal", postcode: "2650" });
}

const actions = async (id: number) =>
  (await db.select({ a: auditLog.action }).from(auditLog).where(eq(auditLog.entityId, String(id)))).map((r) => r.a);

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  await makeHost("ann");
  await makeHost("ben", "submitted");
  await makeHost("cat");
  await db.insert(users).values({ id: "staff1", name: "Staff One", email: "staff1@example.com", emailVerified: true });
});
afterAll(async () => close());

describe("money input", () => {
  it("turns dollar text into whole cents", () => {
    expect(dollarsToCents("$250")).toBe(25000);
    expect(dollarsToCents("1,200.5")).toBe(120050);
    expect(dollarsToCents("249.99")).toBe(24999);
    expect(dollarsToCents("2.505")).toBeNull();
    expect(dollarsToCents("abc")).toBeNull();
  });
});

describe("host listings", () => {
  let id: number;

  it("only lets approved hosts add rooms, prefilled with their area", async () => {
    await expect(createListing(db, "ben")).rejects.toThrow(/approved/);
    id = await createListing(db, "ann");
    const l = await getHostListing(db, "ann", id);
    expect(l).toMatchObject({ status: "draft", suburb: "Kooringal", town: "Wagga Wagga", studentPlaces: 1 });
    expect(await getHostListing(db, "cat", id)).toBeNull(); // other hosts can't see it
  });

  it("saves a half-finished listing but checks what's given", async () => {
    expect(await saveListing(db, "ann", id, { studentPlaces: "1", title: "Sunny room" })).toEqual({ ok: true, reopened: false, liveUpdate: false });
    const badPrice = await saveListing(db, "ann", id, { studentPlaces: "1", weeklyPrice: "lots" });
    expect(badPrice.ok || badPrice.fieldErrors?.weeklyPrice).toMatch(/weekly price/);
    const bad = await saveListing(db, "ann", id, { studentPlaces: "1", minWeeks: "10", maxWeeks: "4", availableFrom: "2027-03-01", availableTo: "2027-02-01" });
    expect(bad.ok).toBe(false);
    if (bad.ok) return;
    expect(Object.keys(bad.fieldErrors!).sort()).toEqual(["availableTo", "maxWeeks"]);
  });

  it("keeps the street address out of the description", async () => {
    const result = await saveListing(db, "ann", id, { ...complete, description: `${complete.description} Find us at 12 Example Street.` });
    expect(result.ok || result.fieldErrors?.description).toMatch(/street address/);
  });

  it("lists what's missing before it can be sent", async () => {
    await expect(submitListing(db, "ann", id)).rejects.toThrow(/Please answer: Type of place.*At least one photo/);
  });

  it("stores the price in cents and sends for review", async () => {
    expect(await saveListing(db, "ann", id, complete)).toEqual({ ok: true, reopened: false, liveUpdate: false });
    expect((await getHostListing(db, "ann", id))!.weeklyPriceCents).toBe(25000);
    await expect(submitListing(db, "ann", id)).rejects.toThrow(/Please answer: At least one photo\./);
    await db.insert(listingPhotos).values({ listingId: id, storageKey: `test/${id}.jpg`, contentType: "image/jpeg", bytes: 10, width: 800, height: 600 });
    await submitListing(db, "ann", id);
    expect((await getHostListing(db, "ann", id))!.status).toBe("submitted");
    const locked = await saveListing(db, "ann", id, complete);
    expect(locked).toMatchObject({ ok: false, error: expect.stringMatching(/review/) });
  });

  it("caps student places per host from the settings table", async () => {
    expect(await getPlatformSetting(db, "max_student_rooms_per_host")).toBe(4);
    const second = await createListing(db, "ann");
    const tooMany = await saveListing(db, "ann", second, { ...complete, studentPlaces: "4" });
    expect(tooMany).toMatchObject({ ok: false, error: expect.stringMatching(/up to 4 student places/) });
    expect(await saveListing(db, "ann", second, { ...complete, studentPlaces: "3" })).toMatchObject({ ok: true });
    await expect(createListing(db, "ann")).rejects.toThrow(ListingError);
    await archiveListing(db, "ann", second); // archived listings free their places
    const third = await createListing(db, "ann");
    await archiveListing(db, "ann", third);
  });

  it("records each step in the audit log", async () => {
    expect(await actions(id)).toEqual(expect.arrayContaining(["listing.created", "listing.submitted"]));
  });

  describe("staff review", () => {
    it("queues submitted listings", async () => {
      const queue = await listListings(db, "submitted");
      expect(queue.map((l) => l.id)).toEqual([id]);
      expect(queue[0]).toMatchObject({ hostName: "ann", weeklyPriceCents: 25000 });
    });

    it("needs a note to ask for changes, and hosts can't review their own", async () => {
      await expect(reviewListing(db, { id, decision: "approve", note: null, actorId: "ann" })).rejects.toThrow(/Someone else/);
      const r = await reviewListing(db, { id, decision: "request_changes", note: "Add the bus route.", actorId: "staff1" });
      expect(r).toMatchObject({ status: "changes_requested", email: "ann@example.com", title: complete.title });
      expect(await saveListing(db, "ann", id, { ...complete, nearby: "Bus 961 to the hospital." })).toMatchObject({ ok: true });
      await submitListing(db, "ann", id);
      expect((await getHostListing(db, "ann", id))!.reviewNote).toBeNull();
    });

    it("approves, then pause, resume; minor edits stay live, material ones go back for review", async () => {
      const live = { ...complete, nearby: "Bus 961 to the hospital." };
      // No room goes live until every adult in the home has a clear police check.
      await expect(reviewListing(db, { id, decision: "approve", note: null, actorId: "staff1" })).rejects.toThrow(/police check/);
      const today = new Date().toISOString().slice(0, 10);
      const check = manualCheckSchema.parse({ subjectName: "Ann Host", subjectIsHost: "yes", checkedOn: today, outcome: "clear" });
      await recordManualCheck(db, { id: "staff1", roles: ["staff"] }, "ann", check);
      await reviewListing(db, { id, decision: "approve", note: null, actorId: "staff1" });
      const approved = (await getHostListing(db, "ann", id))!;
      expect(approved.confirmedAt).toBeInstanceOf(Date);
      await setListingPaused(db, "ann", id, true);
      expect((await getHostListing(db, "ann", id))!.status).toBe("paused");
      await setListingPaused(db, "ann", id, false);
      expect((await getHostListing(db, "ann", id))!.status).toBe("approved");
      // Saving without changes does nothing.
      expect(await saveListing(db, "ann", id, live)).toEqual({ ok: true, reopened: false, liveUpdate: false });
      // A new price and dates update the live listing straight away.
      expect(await saveListing(db, "ann", id, { ...live, weeklyPrice: "260", availableTo: "2027-12-01" })).toEqual({ ok: true, reopened: false, liveUpdate: true });
      expect(await getHostListing(db, "ann", id)).toMatchObject({ status: "approved", weeklyPriceCents: 26000, availableTo: "2027-12-01" });
      // A new description has to be checked again.
      expect(await saveListing(db, "ann", id, { ...live, weeklyPrice: "260", availableTo: "2027-12-01", description: `${complete.description} Now with a new desk.` })).toEqual({
        ok: true,
        reopened: true,
        liveUpdate: false,
      });
      expect((await getHostListing(db, "ann", id))!.status).toBe("draft");
      const log = await db.select({ action: auditLog.action, details: auditLog.details }).from(auditLog).where(eq(auditLog.entityId, String(id)));
      const liveFields = (log.find((r) => r.action === "listing.updated_live")?.details as { fields: string[] }).fields;
      expect([...liveFields].sort()).toEqual(["availableTo", "weeklyPriceCents"]);
      expect(log.find((r) => r.action === "listing.reopened")?.details).toEqual({ fields: ["description"] });
      expect(await actions(id)).toEqual(expect.arrayContaining(["listing.approved", "listing.paused", "listing.resumed", "listing.updated_live", "listing.reopened"]));
    });

    it("won't review a listing that isn't waiting", async () => {
      await expect(reviewListing(db, { id, decision: "reject", note: "x", actorId: "staff1" })).rejects.toThrow(/sent for review/);
    });
  });

  describe("duplicate and yearly check", () => {
    it("copies a listing as a new draft without photos, within the room limit", async () => {
      const copyId = await duplicateListing(db, "ann", id);
      const copy = (await getHostListing(db, "ann", copyId))!;
      expect(copy).toMatchObject({ status: "draft", title: `${complete.title} (copy)`, weeklyPriceCents: 26000, reviewNote: null, confirmedAt: null });
      expect(await db.select().from(listingPhotos).where(eq(listingPhotos.listingId, copyId))).toEqual([]);
      expect(await actions(copyId)).toContain("listing.duplicated");
      await expect(duplicateListing(db, "cat", id)).rejects.toThrow(/doesn't exist/);
      await archiveListing(db, "ann", copyId);
    });

    it("asks for a yearly check on live listings", async () => {
      const now = new Date("2027-06-01T00:00:00Z");
      const at = (days: number) => new Date(now.getTime() - days * 86_400_000);
      expect(reconfirmState({ status: "approved", confirmedAt: at(10) }, now)).toBe("ok");
      expect(reconfirmState({ status: "approved", confirmedAt: at(340) }, now)).toBe("due_soon");
      expect(reconfirmState({ status: "paused", confirmedAt: at(365) }, now)).toBe("overdue");
      expect(reconfirmState({ status: "draft", confirmedAt: at(400) }, now)).toBe("ok");
    });

    it("lets the host confirm a live listing", async () => {
      await expect(confirmListing(db, "ann", id)).rejects.toThrow(/Only live/); // it's a draft again
      await db.insert(listingPhotos).values({ listingId: id, storageKey: `test/${id}-b.jpg`, contentType: "image/jpeg", bytes: 10, width: 800, height: 600 }).onConflictDoNothing();
      await submitListing(db, "ann", id);
      await reviewListing(db, { id, decision: "approve", note: null, actorId: "staff1" });
      const later = new Date(Date.now() + 1000);
      await confirmListing(db, "ann", id, later);
      expect((await getHostListing(db, "ann", id))!.confirmedAt?.getTime()).toBe(later.getTime());
      expect(await actions(id)).toContain("listing.reconfirmed");
    });
  });

  it("lets an admin change the room limit, effective now", async () => {
    await changeRoomLimit(db, { state: "NSW", value: 3, reason: "Testing a lower limit", actorId: "staff1" }, new Date(Date.now() - 1000));
    expect(await getPlatformSetting(db, "max_student_rooms_per_host")).toBe(3);
  });

  it("keeps a separate room limit for each state", async () => {
    await changeRoomLimit(db, { state: "VIC", value: 2, reason: "Testing VIC limit", actorId: "staff1" }, new Date(Date.now() - 1000));
    expect(await getPlatformSetting(db, "max_student_rooms_vic")).toBe(2);
    expect(await getPlatformSetting(db, "max_student_rooms_per_host")).not.toBe(2);
  });

  it("keeps settings history append-only", async () => {
    await expect(db.update(platformSettings).set({ value: 9 })).rejects.toThrow();
  });
});

describe("map location", () => {
  it("looks the address up once per change, and clears it when the address goes", async () => {
    const { updateListingLocation } = await import("@/modules/maps/maps");
    const id = await createListing(db, "cat");
    await saveListing(db, "cat", id, { ...complete, studentPlaces: "1" });
    const asked: string[] = [];
    const geocode = async (a: string) => (asked.push(a), { lat: -35.12, lng: 147.36 });
    await updateListingLocation(db, "cat", id, geocode);
    await updateListingLocation(db, "cat", id, geocode); // unchanged address: no second lookup
    expect(asked).toEqual(["12 Example Street, Turvey Park, Wagga Wagga NSW 2650, Australia"]);
    expect(await getHostListing(db, "cat", id)).toMatchObject({ latitude: -35.12, longitude: 147.36 });
    await updateListingLocation(db, "ann", id, geocode); // not their listing
    await saveListing(db, "cat", id, { ...complete, streetAddress: "", studentPlaces: "1" });
    await updateListingLocation(db, "cat", id, geocode);
    expect(await getHostListing(db, "cat", id)).toMatchObject({ latitude: null, longitude: null, geocodedAddress: null });
    // A failed lookup leaves things as they are, to retry on the next save.
    await saveListing(db, "cat", id, { ...complete, studentPlaces: "1" });
    await updateListingLocation(db, "cat", id, async () => {
      throw new Error("OVER_QUERY_LIMIT");
    });
    expect((await getHostListing(db, "cat", id))!.geocodedAddress).toBeNull();
  });
});
