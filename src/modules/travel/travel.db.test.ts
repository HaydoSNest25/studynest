import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { campuses, listings, travelTimes, users } from "@/db/schema";
import { resetAndMigrate } from "../../../tests/db-setup";
import { travelToCampus, type Router } from "./travel";

let db: Database;
let close: () => Promise<void>;
let room: number;
let campus: number;
const home = { lat: -35.1082, lng: 147.3598 };
const uni = { lat: -35.0586, lng: 147.3486 };

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  await db.insert(users).values({ id: "h", name: "Host", email: "h@example.com", emailVerified: true });
  room = (await db.insert(listings).values({ hostId: "h", title: "Room" }).returning({ id: listings.id }))[0]!.id;
  campus = (await db.insert(campuses).values({ name: "Wagga", institution: "CSU", town: "Wagga Wagga", address: "Boorooma St, Wagga Wagga", latitude: uni.lat, longitude: uni.lng }).returning({ id: campuses.id }))[0]!.id;
});
afterAll(async () => close());

describe("travelToCampus", () => {
  it("looks each mode up once, saves it, and respects the daily cap", async () => {
    const calls: string[] = [];
    const router: Router = async (_f, _t, mode) => {
      calls.push(mode);
      return mode === "transit" ? null : { seconds: 600, metres: 7000 };
    };
    const now = new Date("2027-03-02T00:00:00Z");
    const legs = await travelToCampus(db, { id: room, point: home }, { id: campus, point: uni }, { router, dailyCap: 2, now });
    expect(calls).toEqual(["walk", "bike"]);
    expect(legs.map((l) => l.source)).toEqual(["google", "google", "none", "estimate"]);
    expect(legs[0]).toMatchObject({ minutes: 10, km: 7 });

    const later = await travelToCampus(db, { id: room, point: home }, { id: campus, point: uni }, { router, dailyCap: 10, now });
    expect(calls).toEqual(["walk", "bike", "transit", "drive"]);
    expect(later.map((l) => l.source)).toEqual(["google", "google", "none", "google"]);
    expect(await db.select().from(travelTimes)).toHaveLength(4);

    await travelToCampus(db, { id: room, point: home }, { id: campus, point: uni }, { router, dailyCap: 10, now });
    expect(calls).toHaveLength(4); // all saved now
  });

  it("falls back to estimates when Google errors or the room moved and the cap is spent", async () => {
    const broken: Router = async () => {
      throw new Error("API not enabled");
    };
    const moved = { lat: -35.12, lng: 147.37 };
    const legs = await travelToCampus(db, { id: room, point: moved }, { id: campus, point: uni }, { router: broken, dailyCap: 10, now: new Date("2027-03-02T00:00:00Z") });
    expect(legs.map((l) => l.source)).toEqual(["estimate", "estimate", "none", "estimate"]);
  });
});
