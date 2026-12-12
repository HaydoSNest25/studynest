import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { pageViews } from "@/db/schema";
import { resetAndMigrate } from "../../../tests/db-setup";
import { DAILY_VIEW_CAP, recordView, report } from "./analytics";

let db: Database;
let close: () => Promise<void>;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36";
const ctx = (ip: string, extra: Partial<Parameters<typeof recordView>[2]> = {}) => ({ ip, userAgent: UA, ownHost: "studynest.au", secret: "s".repeat(32), optOut: false, ...extra });

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
});
afterAll(async () => close());

describe("page views", () => {
  it("counts visits without keeping the IP, and respects opt-outs and bots", async () => {
    expect(await recordView(db, { path: "/", referrer: "https://www.facebook.com/x" }, ctx("1.1.1.1"))).toBe(true);
    expect(await recordView(db, { path: "/rooms" }, ctx("1.1.1.1"))).toBe(true);
    expect(await recordView(db, { path: "/rooms/12" }, ctx("1.1.1.1"))).toBe(true);
    expect(await recordView(db, { path: "/rooms", source: "csu-flyer" }, ctx("2.2.2.2"))).toBe(true);
    expect(await recordView(db, { path: "/" }, ctx("3.3.3.3", { optOut: true }))).toBe(false);
    expect(await recordView(db, { path: "/" }, ctx("4.4.4.4", { userAgent: "Googlebot/2.1" }))).toBe(false);
    expect(await recordView(db, { path: "/admin" }, ctx("1.1.1.1"))).toBe(false);
    const rows = await db.select().from(pageViews);
    expect(rows).toHaveLength(4);
    expect(JSON.stringify(rows)).not.toContain("1.1.1.1");

    const r = await report(db, 7);
    expect(r.visits).toBe(2);
    expect(r.views).toBe(4);
    expect(r.studentFunnel.slice(0, 3).map((s) => s.count)).toEqual([2, 2, 1]);
    expect(r.referrers.map((x) => x.name).sort()).toEqual(["csu-flyer", "facebook.com"]);
    expect(r.daily).toHaveLength(7);
  });

  it("stops counting one browser after the daily cap", async () => {
    let counted = 0;
    for (let i = 0; i < DAILY_VIEW_CAP + 3; i++) if (await recordView(db, { path: "/faq" }, ctx("9.9.9.9"))) counted++;
    expect(counted).toBe(DAILY_VIEW_CAP);
  });
});
