import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { hostBackgroundChecks, hostProfiles, listings, profiles, users } from "@/db/schema";
import { closeListingReport, openListingReports, reportListing } from "@/modules/listing-reports/listing-reports";
import { searchPage } from "@/modules/search/results-page";
import { resetAndMigrate } from "../../../tests/db-setup";
import { featuredUntil, featuredWeekPrice, markFeaturePaid, orderFeature, pickFeatured, setFeaturedWeekPrice } from "./featured";

let db: Database;
let close: () => Promise<void>;
const ids: number[] = [];
const now = new Date("2027-03-01T00:00:00Z");

async function host(id: string) {
  await db.insert(users).values({ id, name: `${id} Host`, email: `${id}@example.com`, emailVerified: true });
  await db.insert(profiles).values({ userId: id, givenName: id });
  await db.insert(hostProfiles).values({ userId: id, status: "approved", adultsInHome: 1, town: "Wagga Wagga" });
  await db.insert(hostBackgroundChecks).values({ hostId: id, subjectName: id, subjectIsHost: true, provider: "manual", status: "clear", checkedOn: "2026-01-01", expiresOn: "2099-01-01" });
}

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  await host("pat");
  await host("kim");
  await db.insert(users).values({ id: "ari", name: "Ari Student", email: "ari@example.com", emailVerified: true });
  await db.insert(users).values({ id: "boss", name: "Boss", email: "boss@example.com", emailVerified: true });
  for (let i = 0; i < 15; i++) {
    const [row] = await db
      .insert(listings)
      .values({ hostId: i < 14 ? "pat" : "kim", status: "approved", accommodationType: "room_in_home", title: `Room ${i}`, town: "Wagga Wagga", weeklyPriceCents: 20000 + i * 1000, confirmedAt: new Date(2026, 0, 1 + i) })
      .returning({ id: listings.id });
    ids.push(row!.id);
  }
});
afterAll(() => close());

describe("featured rooms", () => {
  it("starts at A$9.95 a week, and a price of 0 switches it off", async () => {
    expect(await featuredWeekPrice(db, now)).toBe(995); // seeded by migration 0034
    await setFeaturedWeekPrice(db, { valueCents: 0, reason: "Paused", by: "boss", now: new Date("2027-01-01") });
    expect(await featuredWeekPrice(db, now)).toBeNull();
    await expect(orderFeature(db, { hostId: "pat", listingId: ids[0]!, weeks: 1, now })).rejects.toThrow(/isn't available/);
    await setFeaturedWeekPrice(db, { valueCents: 995, reason: "Launch price", by: "boss", now: new Date("2027-01-02") });
    expect(await featuredWeekPrice(db, now)).toBe(995);
  });

  it("only lets a host feature their own room, for 1, 2 or 4 weeks", async () => {
    await expect(orderFeature(db, { hostId: "kim", listingId: ids[0]!, weeks: 1, now })).rejects.toThrow(/isn't one of yours/);
    await expect(orderFeature(db, { hostId: "pat", listingId: ids[0]!, weeks: 3, now })).rejects.toThrow(/1, 2 or 4/);
  });

  it("starts when paid, and buying again extends it", async () => {
    const a = await orderFeature(db, { hostId: "pat", listingId: ids[10]!, weeks: 2, now });
    expect(a.amountCents).toBe(1990);
    const paid = await markFeaturePaid(db, a.id, now);
    expect(paid.endsAt!.toISOString()).toBe("2027-03-15T00:00:00.000Z");
    expect((await markFeaturePaid(db, a.id, now)).id).toBe(a.id); // twice is fine
    const b = await orderFeature(db, { hostId: "pat", listingId: ids[10]!, weeks: 1, now });
    await markFeaturePaid(db, b.id, now);
    expect((await featuredUntil(db, ids[10]!, now))!.toISOString()).toBe("2027-03-22T00:00:00.000Z");
  });

  it("puts featured rooms first on page 1 only, without repeating them, and pages the rest", async () => {
    const p1 = await searchPage(db, { type: [], sort: "price" }, { page: 1, now });
    expect(p1.total).toBe(15);
    expect(p1.featured.map((r) => r.listing.id)).toEqual([ids[10]]);
    expect(p1.results.map((r) => r.listing.id)).not.toContain(ids[10]);
    expect(p1.results).toHaveLength(12);
    expect(p1.pages).toBe(2);
    const p2 = await searchPage(db, { type: [], sort: "price" }, { page: 2, now });
    expect(p2.featured).toHaveLength(0);
    expect(p2.results).toHaveLength(2);
    expect(p2.from).toBe(13);
    // A featured room that doesn't match the filters isn't shown.
    const cheap = await searchPage(db, { type: [], maxPrice: 25000 }, { now });
    expect(cheap.featured).toHaveLength(0);
  });

  it("shares the slots fairly when more rooms are featured than fit", () => {
    const rows = [1, 2, 3, 4, 5].map((id) => ({ listing: { id } }));
    const map = new Map(rows.map((r) => [r.listing.id, now]));
    expect(pickFeatured(rows, map, 0).map((r) => r.listing.id)).toEqual([1, 2, 3]);
    expect(pickFeatured(rows, map, 3).map((r) => r.listing.id)).toEqual([4, 5, 1]);
  });
});

describe("listing reports", () => {
  it("takes one open report per person, never from the host, and staff close it", async () => {
    await expect(reportListing(db, { listingId: ids[0]!, reporterId: "pat", reason: "scam" })).rejects.toThrow(/own room/);
    await expect(reportListing(db, { listingId: ids[0]!, reporterId: "ari", reason: "other" })).rejects.toThrow(/a little/);
    expect((await reportListing(db, { listingId: ids[0]!, reporterId: "ari", reason: "inaccurate", details: "No desk" })).created).toBe(true);
    expect((await reportListing(db, { listingId: ids[0]!, reporterId: "ari", reason: "inaccurate" })).created).toBe(false);
    await reportListing(db, { listingId: ids[1]!, reporterId: "ari", reason: "unsafe", details: "No smoke alarm" });
    const open = await openListingReports(db);
    expect(open[0]!.report.reason).toBe("unsafe"); // safety first
    await closeListingReport(db, { id: open[0]!.report.id, by: "boss", status: "actioned", outcome: "Host fitted alarm" });
    await expect(closeListingReport(db, { id: open[0]!.report.id, by: "boss", status: "dismissed", outcome: "x" })).rejects.toThrow(/already/);
    expect(await openListingReports(db)).toHaveLength(1);
  });
});

describe("paying for featuring", () => {
  it("records a payment only when Stripe says this order was paid in full", async () => {
    const { startFeatureCheckout, confirmFeature } = await import("./featured");
    let paid = false;
    const sessions = new Map<string, { featureId: number; amount: number }>();
    const fake = {
      async create(input: { featureId: number; amountCents: number }) {
        sessions.set("cs_test_1", { featureId: input.featureId, amount: input.amountCents });
        return { id: "cs_test_1", url: "https://checkout.stripe.com/x", paid: false, featureId: input.featureId, amountCents: input.amountCents };
      },
      async retrieve(id: string) {
        const s = sessions.get(id)!;
        return { id, url: null, paid, featureId: s.featureId, amountCents: s.amount };
      },
    };
    const url = await startFeatureCheckout(db, fake, { hostId: "pat", listingId: ids[3]!, weeks: 4, baseUrl: "https://studynest.au", now });
    expect(url).toContain("checkout.stripe.com");
    const featureId = sessions.get("cs_test_1")!.featureId;
    await expect(confirmFeature(db, fake, { hostId: "kim", featureId, sessionId: "cs_test_1", now })).rejects.toThrow(/isn't one of yours/);
    expect(await confirmFeature(db, fake, { hostId: "pat", featureId, sessionId: "cs_test_1", now })).toBeNull();
    paid = true;
    const done = await confirmFeature(db, fake, { hostId: "pat", featureId, sessionId: "cs_test_1", now });
    expect(done?.status).toBe("paid");
    expect(done?.amountCents).toBe(3980);
  });
});
