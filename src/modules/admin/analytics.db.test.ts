import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { listings, users } from "@/db/schema";
import { submitEnquiry } from "@/modules/enquiries/enquiries";
import { grantRole } from "@/modules/auth/roles";
import { resetAndMigrate } from "../../../tests/db-setup";
import { attention, marketplace, navCounts, trends } from "./analytics";
import { adminSearch, resultLinks } from "./search";

let db: Database;
let close: () => Promise<void>;
let account = "";

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  await db.insert(users).values([
    { id: "host1", name: "Robin Host", email: "robin@example.com", emailVerified: true },
    { id: "stu1", name: "Sam Student", email: "sam@uni.edu.au", emailVerified: true },
  ]);
  await grantRole(db, { userId: "host1", role: "host", grantedBy: null, via: "test" });
  await db.insert(listings).values([
    { hostId: "host1", title: "Sunny room near campus", town: "Wagga Wagga", streetAddress: "1 Main St", status: "approved" },
    { hostId: "host1", title: "Quiet study room", town: "Wagga Wagga", streetAddress: "1 Main St", status: "submitted" },
  ]);
  await submitEnquiry(db, { topic: "hosting", name: "Kim", email: "kim@example.com", message: "Interested in hosting." });
  const [h] = await db.select({ n: users.accountNumber }).from(users).where(eq(users.id, "host1"));
  account = h!.n;
});
afterAll(async () => close());

describe("admin overview numbers", () => {
  it("counts 12 weeks, oldest first, with this week's signups at the end", async () => {
    const t = await trends(db);
    expect(t.signups).toHaveLength(12);
    expect(t.signups.at(-1)!.count).toBe(2);
    expect(t.bookings.every((w) => w.count === 0)).toBe(true);
    expect(t.signups[0]!.weekStart < t.signups[11]!.weekStart).toBe(true);
  });

  it("reports marketplace totals", async () => {
    const m = await marketplace(db);
    expect(m).toMatchObject({ liveListings: 1, activeBookings: 0, openProblems: 0, rent30d: 0 });
  });

  it("lists work waiting on staff and matches it to the menu", async () => {
    const items = await attention(db);
    const byKey = Object.fromEntries(items.map((i) => [i.key, i.count]));
    expect(byKey).toMatchObject({ listings: 1, enquiries: 1, safety: 0 });
    expect(navCounts(items)).toMatchObject({ "/admin/listings": 1, "/admin/enquiries": 1, "/admin/problems": 0 });
  });
});

describe("staff quick search", () => {
  it("finds a person by account number, with or without the AC- prefix", async () => {
    for (const q of [account, account.slice(3), account.toLowerCase()]) {
      const r = await adminSearch(db, q);
      expect(r.people.map((p) => p.id)).toEqual(["host1"]);
    }
  });

  it("finds people by name or email and rooms by title or town", async () => {
    expect((await adminSearch(db, "sam@uni")).people.map((p) => p.id)).toEqual(["stu1"]);
    const r = await adminSearch(db, "wagga");
    expect(r.rooms).toHaveLength(2);
    const links = resultLinks(await adminSearch(db, "robin"), String);
    expect(links[0]).toMatchObject({ kind: "Person", href: "/admin/hosts/host1", label: "Robin Host" });
  });

  it("treats wildcards as text and ignores one-letter searches", async () => {
    expect(await adminSearch(db, "%%")).toEqual({ people: [], bookings: [], documents: [], rooms: [] });
    expect((await adminSearch(db, "r")).people).toHaveLength(0);
  });

  it("looks up exact booking and receipt numbers without guessing", async () => {
    const r = await adminSearch(db, "SN-BK-00099");
    expect(r).toEqual({ people: [], bookings: [], documents: [], rooms: [] });
  });
});
