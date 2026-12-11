import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { campuses, conversations, hostBackgroundChecks, hostProfiles, listings, messages, profiles, studentProfiles, users } from "@/db/schema";
import { startEnquiry } from "@/modules/messaging/messaging";
import { resetAndMigrate } from "../../../tests/db-setup";
import { getLiveListing, listSaved, liveTowns, parseFilters, searchListings, setSaved } from "./search";

let db: Database;
let close: () => Promise<void>;
let cheap: number, dear: number, unchecked: number, draft: number, flat: number;
let campusId: number;

const future = "2099-01-01";

async function host(id: string, opts: { status?: "approved" | "submitted"; police?: "clear" | "expired" | "none"; adults?: number } = {}) {
  await db.insert(users).values({ id, name: `${id} Host`, email: `${id}@example.com`, emailVerified: true });
  await db.insert(profiles).values({ userId: id, givenName: id[0]!.toUpperCase() + id.slice(1) });
  await db.insert(hostProfiles).values({ userId: id, status: opts.status ?? "approved", adultsInHome: opts.adults ?? 1, town: "Wagga Wagga" });
  if ((opts.police ?? "clear") !== "none") {
    await db.insert(hostBackgroundChecks).values({
      hostId: id,
      subjectName: id,
      subjectIsHost: true,
      provider: "manual",
      status: "clear",
      checkedOn: "2026-01-01",
      expiresOn: opts.police === "expired" ? "2026-06-01" : future,
    });
  }
}

async function listing(hostId: string, values: Partial<typeof listings.$inferInsert>) {
  const [row] = await db
    .insert(listings)
    .values({
      hostId,
      status: "approved",
      accommodationType: "room_in_home",
      title: "Room",
      suburb: "Kooringal",
      town: "Wagga Wagga",
      streetAddress: "1 Secret St",
      weeklyPriceCents: 25000,
      billsIncluded: true,
      furnishing: "furnished",
      bathroom: "shared",
      parking: "street",
      petsAllowed: false,
      smokingAllowed: false,
      availableFrom: "2027-02-01",
      minWeeks: 4,
      latitude: -35.12,
      longitude: 147.37,
      confirmedAt: new Date(),
      ...values,
    })
    .returning({ id: listings.id });
  return row!.id;
}

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  await host("pat");
  await host("rob", { police: "expired" });
  await host("sue", { status: "submitted" });
  await host("val", { adults: 2 }); // two adults, only the host checked: clear since D-044 (room kept as draft so lists stay small)
  cheap = await listing("pat", { title: "Cheap room", weeklyPriceCents: 20000 });
  dear = await listing("pat", { title: "Ensuite room", weeklyPriceCents: 32000, bathroom: "ensuite", parking: "off_street", billsIncluded: false });
  flat = await listing("pat", { title: "Granny flat", accommodationType: "granny_flat", weeklyPriceCents: 30000, town: "Albury", petsAllowed: true, accessFeatures: ["step_free", "wheelchair", "assistance_animal"] });
  unchecked = await listing("rob", { title: "Police check lapsed" });
  draft = await listing("pat", { title: "Draft", status: "draft" });
  await listing("sue", { title: "Host not approved" });
  await listing("val", { title: "Second adult unchecked", status: "draft" }); // other adults no longer count (D-044)
  const [c] = await db.insert(campuses).values({ institution: "CSU", name: "Wagga", town: "Wagga Wagga", address: "Boorooma St", latitude: -35.06, longitude: 147.35 }).returning({ id: campuses.id });
  campusId = c!.id;
  await db.insert(users).values({ id: "ari", name: "Ari Student", email: "ari@example.com", emailVerified: true });
  await db.insert(studentProfiles).values({
    userId: "ari",
    budgetMaxCents: 26000,
    moveInFrom: "2027-02-15",
    stayWeeks: 40,
    accommodationTypes: ["room_in_home"],
    needsParking: false,
    needsPrivateBathroom: false,
    needsFurnished: true,
    smokes: false,
    campusId,
  });
});
afterAll(async () => close());

describe("live rooms", () => {
  it("shows only approved rooms from approved hosts whose whole household has current police checks", async () => {
    const titles = (await searchListings(db, { type: [] })).map((r) => r.listing.title).sort();
    expect(titles).toEqual(["Cheap room", "Ensuite room", "Granny flat"]);
    expect(await getLiveListing(db, unchecked)).toBeNull();
    expect(await getLiveListing(db, draft)).toBeNull();
    expect(await liveTowns(db)).toEqual(["Albury", "Wagga Wagga"]);
  });

  it("never exposes the street address on the public page", async () => {
    const room = await getLiveListing(db, cheap);
    expect(room!.area).toMatchObject({ radiusMetres: 900 });
    expect(room!.area!.lat).not.toBe(-35.12);
    expect(room!.host.firstName).toBe("Pat");
  });
});

describe("filters", () => {
  it("reads filters from the URL and ignores nonsense", () => {
    expect(parseFilters({ town: "Wagga Wagga", maxPrice: "260", type: ["granny_flat", "castle"], weeks: "500", bills: "1", sort: "drop table" })).toMatchObject({
      town: "Wagga Wagga",
      maxPrice: 26000,
      type: ["granny_flat"],
      weeks: undefined,
      bills: true,
      sort: undefined,
    });
  });

  it("filters by town, price, type and must-haves", async () => {
    const t = async (f: Parameters<typeof parseFilters>[0]) => (await searchListings(db, parseFilters(f))).map((r) => r.listing.title).sort();
    expect(await t({ town: "albury" })).toEqual(["Granny flat"]);
    expect(await t({ maxPrice: "250" })).toEqual(["Cheap room"]);
    expect(await t({ type: "granny_flat" })).toEqual(["Granny flat"]);
    expect(await t({ bills: "1", bathroom: "1" })).toEqual([]);
    expect(await t({ bathroom: "1", parking: "1" })).toEqual(["Ensuite room"]);
    expect(await t({ pets: "1" })).toEqual(["Granny flat"]);
    expect(await t({ moveIn: "2026-12-01" })).toEqual([]);
    expect(await t({ weeks: "2" })).toEqual([]);
  });

  it("sorts by price and by distance to campus", async () => {
    expect((await searchListings(db, parseFilters({ sort: "price" }))).map((r) => r.listing.title)).toEqual(["Cheap room", "Granny flat", "Ensuite room"]);
    const near = await searchListings(db, parseFilters({ campus: String(campusId), sort: "distance", town: "Wagga Wagga" }));
    expect(near[0]!.distanceKm).toBeGreaterThan(0);
  });
});

describe("matching", () => {
  it("ranks rooms that fit the student first, with reasons", async () => {
    const [student] = await db.select().from(studentProfiles).where(eq(studentProfiles.userId, "ari"));
    const [campus] = await db.select().from(campuses);
    const results = await searchListings(db, { type: [], campus: campusId, sort: "match" }, { student, campus, viewerId: "ari" });
    expect(results[0]!.listing.title).toBe("Cheap room");
    expect(results[0]!.match!.score).toBe(93); // 6.5 km from campus earns part of the distance points
    expect(results[0]!.match!.check).toEqual([]);
    expect(results[0]!.match!.good).toContain("Available when you need it");
    const flatResult = results.find((r) => r.listing.id === flat)!;
    expect(flatResult.match!.check).toContain("Not a type of place you chose");
    const dearResult = results.find((r) => r.listing.id === dear)!;
    expect(dearResult.match!.check.join()).toMatch(/\$60 a week over your budget/);
  });
});

describe("access needs", () => {
  it("filters by access features and matches an assistance animal separately from pets", async () => {
    const t = async (f: Parameters<typeof parseFilters>[0]) => (await searchListings(db, parseFilters(f))).map((r) => r.listing.title).sort();
    expect(await t({ access: ["step_free", "wheelchair"] })).toEqual(["Granny flat"]);
    expect(await t({ access: "assistance_animal" })).toEqual(["Granny flat"]);
    expect(await t({ access: ["ground_floor", "bogus"] })).toEqual([]);

    const [student] = await db.select().from(studentProfiles).where(eq(studentProfiles.userId, "ari"));
    const needs = { ...student!, accessNeeds: ["step_free", "assistance_animal"] as const, accommodationTypes: null, pet: null };
    const results = await searchListings(db, { type: [] }, { student: { ...needs, accessNeeds: [...needs.accessNeeds] }, campus: null, viewerId: "ari" });
    const byTitle = Object.fromEntries(results.map((r) => [r.listing.title, r.match!]));
    expect(byTitle["Granny flat"]!.good).toContain("Has the access features you need");
    expect(byTitle["Granny flat"]!.check.join()).not.toMatch(/pets/i);
    expect(byTitle["Cheap room"]!.check.join()).toMatch(/Not listed: step-free entry, assistance animals welcome/);
  });
});

describe("saved rooms and questions to hosts", () => {
  it("saves only live rooms", async () => {
    expect(await setSaved(db, "ari", unchecked, true)).toBe(false);
    await setSaved(db, "ari", cheap, true);
    await setSaved(db, "ari", cheap, true);
    expect(await listSaved(db, "ari")).toEqual([cheap]);
    await setSaved(db, "ari", cheap, false);
    expect(await listSaved(db, "ari")).toEqual([]);
  });

  it("lets a student ask about a live room, masking contact details, in one conversation per room", async () => {
    const student = { id: "ari", roles: ["student"] as const };
    await expect(startEnquiry(db, { id: "pat", roles: ["host"] }, cheap, "Hi")).rejects.toThrow(/Only students/);
    await expect(startEnquiry(db, student, unchecked, "Hi")).rejects.toThrow(/isn't available/);
    const first = await startEnquiry(db, student, cheap, "Is the room still free? Call me on 0412 345 678");
    const again = await startEnquiry(db, student, cheap, "Also, is there a desk?");
    expect(again.conversationId).toBe(first.conversationId);
    expect(first.hostId).toBe("pat");
    const [c] = await db.select().from(conversations).where(eq(conversations.id, first.conversationId));
    expect(c).toMatchObject({ kind: "enquiry", hostId: "pat", studentId: "ari", listingId: cheap });
    const msgs = await db.select().from(messages).where(eq(messages.conversationId, first.conversationId));
    expect(msgs).toHaveLength(2);
    expect(msgs[0]!.body).not.toContain("0412 345 678");
    expect(msgs[0]!.masked).toBe(true);
  });
});
