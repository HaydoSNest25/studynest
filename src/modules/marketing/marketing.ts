// Ads and partner links (D-060). Direct-sold ads typed in by staff, shown only in spaces
// staff have switched on, always labelled "Ad". Partner (affiliate) links live on the
// Student deals page with a plain disclosure. No ad network, no tracking scripts and no
// personal data: only daily totals of views and clicks.
import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { adCampaigns, adDailyStats, adSlots, auditLog, partnerDailyClicks, partnerLinks } from "@/db/schema";
import { parseAudToCents } from "@/lib/money";
import { sydneyToday } from "@/modules/ledger/ledger";
import { screenMessage } from "@/modules/messaging/contact-details";

export class MarketingError extends Error {}

export type AdSlotKey = (typeof adSlots.$inferSelect)["slot"];
export const AD_SLOTS: Record<AdSlotKey, { label: string; where: string }> = {
  home: { label: "Home Page", where: "Below the 'How it works' steps on the home page" },
  search: { label: "Room Search", where: "In room search results, after the first six rooms" },
  student_home: { label: "Student Home", where: "At the bottom of a signed-in student's home page" },
};

export type PartnerCategory = (typeof partnerLinks.$inferSelect)["category"];
export const PARTNER_CATEGORIES: Record<PartnerCategory, string> = {
  moving: "Moving and storage",
  insurance: "Contents insurance",
  internet: "Phone and internet",
  furniture: "Furniture and homewares",
  banking: "Banking and budgeting",
  travel: "Getting around",
  study: "Study tools",
  other: "Other",
};

// Ideas shown to staff when they're looking for advertisers or partners. Types of business,
// never named companies: who to approach is the team's call.
export const AD_IDEAS = [
  "Local removalists and man-with-a-van services",
  "Bike shops and car share near campus",
  "Cafés, gyms and food delivery near campus",
  "Tutoring, driving lessons and study skills courses",
  "Local op shops and second-hand furniture stores",
];
export const PARTNER_IDEAS: { category: PartnerCategory; idea: string }[] = [
  { category: "insurance", idea: "Renters' contents insurance that covers a single room" },
  { category: "internet", idea: "Prepaid mobile and no-contract home internet" },
  { category: "moving", idea: "Self-storage over the summer break" },
  { category: "furniture", idea: "Flat-pack furniture and bedding delivered to regional towns" },
  { category: "banking", idea: "Fee-free student bank accounts and budgeting apps" },
];

const https = z
  .string()
  .trim()
  .url("Enter the full web address, starting with https://")
  .max(500)
  .refine((u) => u.startsWith("https://"), "Links must start with https://");

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date.");
const optionalCents = z
  .string()
  .trim()
  .optional()
  .transform((v, ctx) => {
    if (!v) return null;
    const cents = parseAudToCents(v);
    if (cents == null) {
      ctx.addIssue({ code: "custom", message: "Enter the price in dollars, like 150 or 150.00." });
      return z.NEVER;
    }
    return cents;
  });

export const adSchema = z
  .object({
    slot: z.enum(["home", "search", "student_home"]),
    advertiser: z.string().trim().min(2, "Who is the advertiser?").max(80),
    headline: z.string().trim().min(3, "Add a headline.").max(60, "Keep the headline under 60 characters."),
    body: z.string().trim().min(10, "Add a line about the offer.").max(160, "Keep it under 160 characters."),
    cta: z.string().trim().min(2, "Add button words, like 'See the offer'.").max(24, "Keep the button under 24 characters."),
    url: https,
    startsOn: isoDay,
    endsOn: isoDay,
    price: optionalCents,
    notes: z.string().trim().max(500).optional().transform((v) => v || null),
  })
  .refine((a) => a.endsOn >= a.startsOn, { message: "The end date must be on or after the start date.", path: ["endsOn"] });

function checkWords(...texts: string[]) {
  if (texts.some((t) => screenMessage(t).masked)) throw new MarketingError("Leave phone numbers, emails, addresses and swearing out of the ad. Put contact details on the advertiser's own page.");
}

type Who = { id: string };
const audit = (db: Pick<Database, "insert">, who: Who, action: string, id: number | string) =>
  db.insert(auditLog).values({ actorUserId: who.id, action, entityType: action.split(".")[0]!, entityId: String(id) });

// ---- Ad spaces ----

export async function listAdSlots(db: Pick<Database, "select">) {
  const rows = await db.select().from(adSlots);
  return (Object.keys(AD_SLOTS) as AdSlotKey[]).map((slot) => ({ slot, ...AD_SLOTS[slot], enabled: rows.find((r) => r.slot === slot)?.enabled ?? false }));
}

export async function setAdSlot(db: Database, who: Who, slot: AdSlotKey, enabled: boolean, now = new Date()) {
  await db
    .insert(adSlots)
    .values({ slot, enabled, updatedBy: who.id, updatedAt: now })
    .onConflictDoUpdate({ target: adSlots.slot, set: { enabled, updatedBy: who.id, updatedAt: now } });
  await audit(db, who, enabled ? "ads.slot_on" : "ads.slot_off", slot);
}

// ---- Ads ----

export async function createAd(db: Database, who: Who, input: z.infer<typeof adSchema>, now = new Date()) {
  checkWords(input.headline, input.body, input.cta, input.advertiser);
  const { price, ...rest } = input;
  const [ad] = await db.insert(adCampaigns).values({ ...rest, priceCents: price, createdBy: who.id, createdAt: now, updatedAt: now }).returning();
  await audit(db, who, "ad.created", ad!.id);
  return ad!;
}

export async function updateAd(db: Database, who: Who, id: number, input: z.infer<typeof adSchema>, now = new Date()) {
  checkWords(input.headline, input.body, input.cta, input.advertiser);
  const { price, ...rest } = input;
  const [ad] = await db.update(adCampaigns).set({ ...rest, priceCents: price, updatedAt: now }).where(eq(adCampaigns.id, id)).returning();
  if (!ad) throw new MarketingError("That ad isn't there.");
  await audit(db, who, "ad.updated", id);
  return ad;
}

export async function setAdStatus(db: Database, who: Who, id: number, status: "draft" | "live" | "paused" | "ended", now = new Date()) {
  const [ad] = await db.update(adCampaigns).set({ status, updatedAt: now }).where(eq(adCampaigns.id, id)).returning();
  if (!ad) throw new MarketingError("That ad isn't there.");
  await audit(db, who, `ad.${status}`, id);
  return ad;
}

export async function getAd(db: Pick<Database, "select">, id: number) {
  const [ad] = await db.select().from(adCampaigns).where(eq(adCampaigns.id, id));
  return ad ?? null;
}

/** Every ad with its total views and clicks, newest first. */
export async function listAds(db: Pick<Database, "select">) {
  return db
    .select({
      ad: adCampaigns,
      views: sql<number>`coalesce((select sum(${adDailyStats.views}) from ${adDailyStats} where ${adDailyStats.campaignId} = ${adCampaigns.id}), 0)::int`,
      clicks: sql<number>`coalesce((select sum(${adDailyStats.clicks}) from ${adDailyStats} where ${adDailyStats.campaignId} = ${adCampaigns.id}), 0)::int`,
    })
    .from(adCampaigns)
    .orderBy(desc(adCampaigns.createdAt))
    .limit(200);
}

/** Ads that may show in a space today: space switched on, ad live, today within its dates. */
export async function liveAdsFor(db: Pick<Database, "select">, slot: AdSlotKey, now = new Date()) {
  const today = sydneyToday(now);
  const [s] = await db.select({ enabled: adSlots.enabled }).from(adSlots).where(eq(adSlots.slot, slot));
  if (!s?.enabled) return [];
  return db
    .select({ id: adCampaigns.id, advertiser: adCampaigns.advertiser, headline: adCampaigns.headline, body: adCampaigns.body, cta: adCampaigns.cta })
    .from(adCampaigns)
    .where(and(eq(adCampaigns.slot, slot), eq(adCampaigns.status, "live"), lte(adCampaigns.startsOn, today), gte(adCampaigns.endsOn, today)));
}

/** One live ad for a space, rotating fairly between them. */
export async function pickAd(db: Pick<Database, "select">, slot: AdSlotKey, now = new Date(), random = Math.random) {
  const ads = await liveAdsFor(db, slot, now);
  return ads.length ? ads[Math.floor(random() * ads.length)]! : null;
}

async function bumpAd(db: Pick<Database, "insert">, id: number, field: "views" | "clicks", now: Date) {
  const day = sydneyToday(now);
  await db
    .insert(adDailyStats)
    .values({ campaignId: id, day, [field]: 1 })
    .onConflictDoUpdate({ target: [adDailyStats.campaignId, adDailyStats.day], set: { [field]: sql`${adDailyStats[field]} + 1` } });
}

/** Counts a view of a live ad. Ignores anything that isn't live right now. */
export async function recordAdView(db: Database, id: number, now = new Date()) {
  const ad = await getAd(db, id);
  const today = sydneyToday(now);
  if (!ad || ad.status !== "live" || ad.startsOn > today || ad.endsOn < today) return false;
  await bumpAd(db, id, "views", now);
  return true;
}

/** Counts a click and returns where to send the visitor (any ad that exists, so old links still work). */
export async function recordAdClick(db: Database, id: number, now = new Date()) {
  const ad = await getAd(db, id);
  if (!ad) return null;
  if (ad.status === "live") await bumpAd(db, id, "clicks", now);
  return ad.url;
}

/** Daily totals for one ad over its run, for the staff report and CSV. */
export async function adStats(db: Pick<Database, "select">, id: number) {
  return db.select({ day: adDailyStats.day, views: adDailyStats.views, clicks: adDailyStats.clicks }).from(adDailyStats).where(eq(adDailyStats.campaignId, id)).orderBy(adDailyStats.day);
}

// ---- Partner links ----

export function partnerSlug(name: string) {
  return (
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "partner"
  );
}

export const partnerSchema = z.object({
  partner: z.string().trim().min(2, "Name the partner.").max(80),
  category: z.enum(["moving", "insurance", "internet", "furniture", "banking", "travel", "study", "other"]),
  blurb: z.string().trim().min(10, "Say what the offer is.").max(200, "Keep it under 200 characters."),
  url: https,
  dealNote: z.string().trim().max(500).optional().transform((v) => v || null),
});

export async function createPartner(db: Database, who: Who, input: z.infer<typeof partnerSchema>, now = new Date()) {
  checkWords(input.partner, input.blurb);
  return db.transaction(async (tx) => {
    const base = partnerSlug(input.partner);
    const taken = new Set((await tx.select({ slug: partnerLinks.slug }).from(partnerLinks).where(sql`${partnerLinks.slug} = ${base} or ${partnerLinks.slug} like ${base + "-%"}`)).map((r) => r.slug));
    let slug = base;
    for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
    const [p] = await tx.insert(partnerLinks).values({ ...input, slug, createdBy: who.id, createdAt: now, updatedAt: now }).returning();
    await audit(tx, who, "partner.created", p!.id);
    return p!;
  });
}

export async function updatePartner(db: Database, who: Who, id: number, input: z.infer<typeof partnerSchema>, now = new Date()) {
  checkWords(input.partner, input.blurb);
  const [p] = await db.update(partnerLinks).set({ ...input, updatedAt: now }).where(eq(partnerLinks.id, id)).returning();
  if (!p) throw new MarketingError("That partner isn't there.");
  await audit(db, who, "partner.updated", id);
  return p;
}

export async function setPartnerStatus(db: Database, who: Who, id: number, status: "proposed" | "active" | "paused", now = new Date()) {
  const [p] = await db.update(partnerLinks).set({ status, updatedAt: now }).where(eq(partnerLinks.id, id)).returning();
  if (!p) throw new MarketingError("That partner isn't there.");
  await audit(db, who, `partner.${status}`, id);
  return p;
}

export async function getPartner(db: Pick<Database, "select">, id: number) {
  const [p] = await db.select().from(partnerLinks).where(eq(partnerLinks.id, id));
  return p ?? null;
}

export async function listPartners(db: Pick<Database, "select">) {
  return db
    .select({
      p: partnerLinks,
      clicks: sql<number>`coalesce((select sum(${partnerDailyClicks.clicks}) from ${partnerDailyClicks} where ${partnerDailyClicks.partnerId} = ${partnerLinks.id}), 0)::int`,
      last30: sql<number>`coalesce((select sum(${partnerDailyClicks.clicks}) from ${partnerDailyClicks} where ${partnerDailyClicks.partnerId} = ${partnerLinks.id} and ${partnerDailyClicks.day} > current_date - 30), 0)::int`,
    })
    .from(partnerLinks)
    .orderBy(desc(partnerLinks.createdAt))
    .limit(200);
}

/** What the public Student deals page shows: active partners only, without staff notes. */
export async function activePartners(db: Pick<Database, "select">) {
  return db
    .select({ slug: partnerLinks.slug, partner: partnerLinks.partner, category: partnerLinks.category, blurb: partnerLinks.blurb })
    .from(partnerLinks)
    .where(eq(partnerLinks.status, "active"))
    .orderBy(partnerLinks.category, partnerLinks.partner);
}

/** Counts a click on an active partner link and returns its address; null if not active. */
export async function followPartner(db: Database, slug: string, now = new Date()) {
  if (!/^[a-z0-9-]{1,60}$/.test(slug)) return null;
  const [p] = await db.select().from(partnerLinks).where(eq(partnerLinks.slug, slug));
  if (!p || p.status !== "active") return null;
  await db
    .insert(partnerDailyClicks)
    .values({ partnerId: p.id, day: sydneyToday(now), clicks: 1 })
    .onConflictDoUpdate({ target: [partnerDailyClicks.partnerId, partnerDailyClicks.day], set: { clicks: sql`${partnerDailyClicks.clicks} + 1` } });
  return p.url;
}
