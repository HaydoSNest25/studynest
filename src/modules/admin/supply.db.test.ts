import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { hostProfiles, listings, users } from "@/db/schema";
import { resetAndMigrate } from "../../../tests/db-setup";
import { supplyByTown } from "./supply";

let db: Database;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  const hosts = [
    ["h1", "Wagga Wagga", "approved"],
    ["h2", " wagga wagga ", "approved"],
    ["h3", "Wagga Wagga", "submitted"],
    ["h4", "Bathurst", "draft"],
    ["h5", null, "draft"],
  ] as const;
  for (const [id, town, status] of hosts) {
    await db.insert(users).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });
    await db.insert(hostProfiles).values({ userId: id, town, status });
  }
  await db.insert(listings).values([
    { hostId: "h1", town: "Wagga Wagga", status: "approved", studentPlaces: 2, weeklyPriceCents: 25_000 },
    { hostId: "h2", town: "Wagga Wagga", status: "approved", studentPlaces: 1, weeklyPriceCents: 30_000 },
    { hostId: "h2", town: "Wagga Wagga", status: "submitted", studentPlaces: 1, weeklyPriceCents: 99_000 },
    { hostId: "h1", town: "Wagga Wagga", status: "draft", studentPlaces: 1 },
  ]);
});
afterAll(async () => close());

describe("supply by town", () => {
  it("groups towns however they were typed and counts only live rooms as supply", async () => {
    const rows = await supplyByTown(db);
    expect(rows).toEqual([
      {
        town: "Wagga Wagga",
        hostsInProgress: 0,
        hostsToReview: 1,
        hostsApproved: 2,
        listingsLive: 2,
        placesLive: 3,
        listingsInReview: 1,
        medianWeeklyCents: 27_500,
      },
      {
        town: "Bathurst",
        hostsInProgress: 1,
        hostsToReview: 0,
        hostsApproved: 0,
        listingsLive: 0,
        placesLive: 0,
        listingsInReview: 0,
        medianWeeklyCents: null,
      },
    ]);
  });
});
