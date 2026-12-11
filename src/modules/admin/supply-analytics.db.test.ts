import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { campuses, hostProfiles, listings, studentProfiles, users } from "@/db/schema";
import { resetAndMigrate } from "../../../tests/db-setup";
import { areaAnalytics, byState, campusAnalytics, filterAreas, sortAreas, supplyTrends } from "./supply-analytics";

let db: Database;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  const hosts = [
    ["h1", "Wagga Wagga", "2650", "approved"],
    ["h2", " wagga wagga ", "2650", "approved"],
    ["h3", "Wagga Wagga", "2650", "submitted"],
    ["h4", "Bathurst", "2795", "draft"],
    ["h5", "Ballarat", "3350", "approved"],
  ] as const;
  for (const [id, town, postcode, status] of hosts) {
    await db.insert(users).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });
    await db.insert(hostProfiles).values({ userId: id, town, postcode, status });
  }
  await db.insert(listings).values([
    { hostId: "h1", town: "Wagga Wagga", postcode: "2650", status: "approved", studentPlaces: 2, weeklyPriceCents: 25_000, latitude: -35.11, longitude: 147.37 },
    { hostId: "h2", town: "Wagga Wagga", postcode: "2650", status: "approved", studentPlaces: 1, weeklyPriceCents: 30_000, latitude: -35.12, longitude: 147.36 },
    { hostId: "h2", town: "Wagga Wagga", postcode: "2650", status: "submitted", studentPlaces: 1, weeklyPriceCents: 99_000 },
    { hostId: "h5", town: "Ballarat", postcode: "3350", status: "approved", studentPlaces: 3, weeklyPriceCents: 28_000, latitude: -37.56, longitude: 143.85 },
  ]);
  const [csu] = await db.insert(campuses).values({ name: "Wagga Wagga", institution: "CSU", town: "Wagga Wagga", address: "Boorooma St", latitude: -35.06, longitude: 147.35 }).returning();
  for (let i = 0; i < 8; i++) {
    await db.insert(users).values({ id: `s${i}`, name: `s${i}`, email: `s${i}@example.com`, emailVerified: true });
    await db.insert(studentProfiles).values({ userId: `s${i}`, preferredTown: i < 7 ? "Wagga Wagga" : "Orange", campusId: i < 5 ? csu!.id : null, budgetMaxCents: 26_000 });
  }
});
afterAll(async () => close());

describe("supply and demand", () => {
  it("adds up each town however it was typed, with demand and a gap", async () => {
    const rows = await areaAnalytics(db);
    const wagga = rows.find((r) => r.town === "Wagga Wagga")!;
    expect(wagga).toMatchObject({
      state: "NSW",
      hostsApproved: 2,
      hostsPipeline: 1,
      roomsLive: 2,
      placesLive: 3,
      roomsInReview: 1,
      medianWeeklyCents: 27_500,
      studentsLooking: 7,
      medianBudgetCents: 26_000,
      campuses: 1,
      gap: 4,
      status: "shortage",
    });
    expect(wagga.lat).toBeCloseTo(-35.12, 1);
    expect(rows.find((r) => r.town === "Ballarat")).toMatchObject({ state: "VIC", status: "surplus", gap: -3 });
    expect(rows.find((r) => r.town === "Orange")).toMatchObject({ state: null, studentsLooking: 1, status: "shortage", lat: null });
    expect(sortAreas(rows, "gap")[0]!.town).toBe("Wagga Wagga");
    expect(filterAreas(rows, { state: "VIC" }).map((r) => r.town)).toEqual(["Ballarat"]);
    expect(byState(rows).map((s) => s.state)).toEqual(["NSW", "VIC", "Unknown"]);
  });

  it("counts places near each campus and students who chose it", async () => {
    const [c] = await campusAnalytics(db);
    expect(c).toMatchObject({ institution: "CSU", studentsChoosing: 5, placesWithin10km: 3, gap: 2, state: "NSW" });
  });

  it("gives 12 weeks of growth", async () => {
    const t = await supplyTrends(db);
    expect(t.studentsJoined).toHaveLength(12);
    expect(t.studentsJoined.at(-1)!.count).toBe(8);
  });
});
