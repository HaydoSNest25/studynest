import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { users } from "@/db/schema";
import { resetAndMigrate } from "../../../tests/db-setup";
import {
  activePartners,
  adSchema,
  adStats,
  createAd,
  createPartner,
  followPartner,
  listAds,
  listAdSlots,
  listPartners,
  partnerSchema,
  pickAd,
  recordAdClick,
  recordAdView,
  setAdSlot,
  setAdStatus,
  setPartnerStatus,
  updateAd,
} from "./marketing";

let db: Database;
let close: () => Promise<void>;
const me = { id: "mk" };
const now = new Date("2027-03-10T01:00:00Z");
const ad = adSchema.parse({
  slot: "home",
  advertiser: "Wagga Bikes",
  headline: "10% off a commuter bike",
  body: "Show your student card in store for 10% off any commuter bike.",
  cta: "See bikes",
  url: "https://example.com/bikes",
  startsOn: "2027-03-01",
  endsOn: "2027-03-31",
  price: "150",
});

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  await db.insert(users).values({ id: "mk", name: "Morgan Marketing", email: "mk@example.com", emailVerified: true });
});
afterAll(async () => close());

describe("ads", () => {
  it("checks the form", () => {
    expect(ad.price).toBe(15000);
    expect(adSchema.safeParse({ ...ad, price: "", url: "http://example.com" }).success).toBe(false);
    expect(adSchema.safeParse({ ...ad, price: "", endsOn: "2027-02-01" }).success).toBe(false);
    expect(adSchema.safeParse({ ...ad, price: "1.234" }).success).toBe(false);
  });

  it("every space starts off; an ad shows only when live, in its dates, and its space is on", async () => {
    expect((await listAdSlots(db)).every((s) => !s.enabled)).toBe(true);
    await expect(createAd(db, me, { ...ad, body: "Call 0412 345 678 for a deal on bikes today" }, now)).rejects.toThrow(/phone numbers/);
    const a = await createAd(db, me, ad, now);
    expect(a).toMatchObject({ status: "draft", priceCents: 15000 });
    expect(await pickAd(db, "home", now)).toBeNull();
    await setAdStatus(db, me, a.id, "live", now);
    expect(await pickAd(db, "home", now)).toBeNull(); // space still off
    await setAdSlot(db, me, "home", true, now);
    expect(await pickAd(db, "home", now)).toMatchObject({ id: a.id, headline: ad.headline });
    expect(await pickAd(db, "search", now)).toBeNull();
    expect(await pickAd(db, "home", new Date("2027-04-02T01:00:00Z"))).toBeNull(); // after end date
    await updateAd(db, me, a.id, { ...ad, headline: "15% off a commuter bike" }, now);
    expect((await pickAd(db, "home", now))!.headline).toBe("15% off a commuter bike");
  });

  it("counts daily views and clicks only while live", async () => {
    const a = (await listAds(db))[0]!.ad;
    expect(await recordAdView(db, a.id, now)).toBe(true);
    await recordAdView(db, a.id, now);
    expect(await recordAdClick(db, a.id, now)).toBe("https://example.com/bikes");
    await recordAdView(db, a.id, new Date("2027-03-11T01:00:00Z"));
    expect(await adStats(db, a.id)).toEqual([
      { day: "2027-03-10", views: 2, clicks: 1 },
      { day: "2027-03-11", views: 1, clicks: 0 },
    ]);
    await setAdStatus(db, me, a.id, "paused", now);
    expect(await recordAdView(db, a.id, now)).toBe(false);
    expect(await recordAdClick(db, a.id, now)).toBe("https://example.com/bikes"); // link still works, not counted
    expect(await recordAdClick(db, 999999, now)).toBeNull();
    expect((await listAds(db))[0]).toMatchObject({ views: 3, clicks: 1 });
    expect(await pickAd(db, "home", now)).toBeNull();
  });
});

describe("partner links", () => {
  const p = partnerSchema.parse({ partner: "Move Mates", category: "moving", blurb: "Student rates on small moves and boxes.", url: "https://example.com/move?ref=sn", dealNote: "8% commission" });

  it("only active partners show and count clicks; deal notes stay private", async () => {
    const a = await createPartner(db, me, p, now);
    const b = await createPartner(db, me, p, now);
    expect([a.slug, b.slug]).toEqual(["move-mates", "move-mates-2"]);
    expect(await activePartners(db)).toEqual([]);
    expect(await followPartner(db, a.slug, now)).toBeNull();
    await setPartnerStatus(db, me, a.id, "active", now);
    const shown = await activePartners(db);
    expect(shown).toEqual([{ slug: "move-mates", partner: "Move Mates", category: "moving", blurb: p.blurb }]);
    expect(JSON.stringify(shown)).not.toContain("commission");
    expect(await followPartner(db, "move-mates", now)).toBe("https://example.com/move?ref=sn");
    await followPartner(db, "move-mates", now);
    expect(await followPartner(db, "../etc", now)).toBeNull();
    expect((await listPartners(db)).find((r) => r.p.id === a.id)).toMatchObject({ clicks: 2 });
    await setPartnerStatus(db, me, a.id, "paused", now);
    expect(await followPartner(db, "move-mates", now)).toBeNull();
  });
});
