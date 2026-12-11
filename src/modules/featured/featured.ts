// Featured rooms (D-040): a paid placement a host buys for a live room. Featured rooms
// are shown first in searches they ALREADY match, at most FEATURED_SLOTS at a time,
// and always labelled as paid. They never change a room's match score.
// The weekly price is a versioned setting (price_settings); with no price set,
// featuring is switched off. Payments are Stripe test mode only (D-010).
import { and, desc, eq, gt, inArray, lte } from "drizzle-orm";
import type { Database } from "@/db/client";
import { auditLog, listingFeatures, listings, priceSettings } from "@/db/schema";
import { isListingLive } from "@/modules/search/search";

export const FEATURE_WEEKS = [1, 2, 4] as const;
export type FeatureWeeks = (typeof FEATURE_WEEKS)[number];
/** The most featured rooms shown at the top of one search. */
export const FEATURED_SLOTS = 3;
const WEEK_MS = 7 * 86_400_000;

export class FeatureError extends Error {}

/** The weekly price in cents in force at `at`, or null when featuring is off (no price, or 0). */
export async function featuredWeekPrice(db: Database, at: Date = new Date()): Promise<number | null> {
  const [row] = await db
    .select({ cents: priceSettings.valueCents })
    .from(priceSettings)
    .where(and(eq(priceSettings.key, "featured_week_price_cents"), lte(priceSettings.effectiveFrom, at)))
    .orderBy(desc(priceSettings.effectiveFrom))
    .limit(1);
  return row && row.cents > 0 ? row.cents : null;
}

export async function featuredPriceHistory(db: Database) {
  return db
    .select()
    .from(priceSettings)
    .where(eq(priceSettings.key, "featured_week_price_cents"))
    .orderBy(desc(priceSettings.effectiveFrom))
    .limit(10);
}

/** Staff set (or switch off, with 0) the weekly price. A new version; history is kept. */
export async function setFeaturedWeekPrice(db: Database, input: { valueCents: number; reason: string; by: string; now?: Date }) {
  if (!Number.isSafeInteger(input.valueCents) || input.valueCents < 0 || input.valueCents > 100000) throw new FeatureError("Enter a weekly price between $0 and $1,000.");
  if (!input.reason.trim()) throw new FeatureError("Say why the price is changing.");
  const now = input.now ?? new Date();
  await db.transaction(async (tx) => {
    await tx.insert(priceSettings).values({ key: "featured_week_price_cents", valueCents: input.valueCents, effectiveFrom: now, reason: input.reason.trim(), createdBy: input.by });
    await tx.insert(auditLog).values({ actorUserId: input.by, action: "price.featured_week", entityType: "price_setting", entityId: "featured_week_price_cents", details: { valueCents: input.valueCents } });
  });
}

/** A host asks to feature one of their live rooms. Makes a pending order at today's price. */
export async function orderFeature(db: Database, input: { hostId: string; listingId: number; weeks: number; now?: Date }) {
  if (!(FEATURE_WEEKS as readonly number[]).includes(input.weeks)) throw new FeatureError("Choose 1, 2 or 4 weeks.");
  const price = await featuredWeekPrice(db, input.now);
  if (!price) throw new FeatureError("Featuring isn't available yet.");
  const [l] = await db.select({ hostId: listings.hostId }).from(listings).where(eq(listings.id, input.listingId));
  if (!l || l.hostId !== input.hostId) throw new FeatureError("That room isn't one of yours.");
  if (!(await isListingLive(db, input.listingId))) throw new FeatureError("Only live rooms can be featured. Once the room is approved and live, try again.");
  const [row] = await db
    .insert(listingFeatures)
    .values({ listingId: input.listingId, hostId: input.hostId, weeks: input.weeks, weekPriceCents: price, amountCents: price * input.weeks })
    .returning();
  return row!;
}

export async function attachCheckout(db: Database, featureId: number, sessionId: string) {
  await db.update(listingFeatures).set({ checkoutSessionId: sessionId }).where(and(eq(listingFeatures.id, featureId), eq(listingFeatures.status, "pending")));
}

/**
 * Records a confirmed payment. The featured time starts now, or straight after any
 * featured time the room already has, so buying again extends it. Safe to call twice.
 */
export async function markFeaturePaid(db: Database, featureId: number, now: Date = new Date()) {
  return db.transaction(async (tx) => {
    const [f] = await tx.select().from(listingFeatures).where(eq(listingFeatures.id, featureId)).for("update");
    if (!f) throw new FeatureError("That order isn't there.");
    if (f.status === "paid") return f;
    if (f.status !== "pending") throw new FeatureError("That order was cancelled.");
    const [latest] = await tx
      .select({ endsAt: listingFeatures.endsAt })
      .from(listingFeatures)
      .where(and(eq(listingFeatures.listingId, f.listingId), eq(listingFeatures.status, "paid"), gt(listingFeatures.endsAt, now)))
      .orderBy(desc(listingFeatures.endsAt))
      .limit(1);
    const startsAt = latest?.endsAt && latest.endsAt > now ? latest.endsAt : now;
    const [paid] = await tx
      .update(listingFeatures)
      .set({ status: "paid", paidAt: now, startsAt, endsAt: new Date(startsAt.getTime() + f.weeks * WEEK_MS) })
      .where(eq(listingFeatures.id, featureId))
      .returning();
    await tx.insert(auditLog).values({ actorUserId: f.hostId, action: "listing.featured", entityType: "listing", entityId: String(f.listingId), details: { featureId, weeks: f.weeks, amountCents: f.amountCents } });
    return paid!;
  });
}

/** Rooms featured right now (paid, started, not ended), with when each one ends. */
export async function featuredNow(db: Database, listingIds: number[], now: Date = new Date()) {
  if (!listingIds.length) return new Map<number, Date>();
  const rows = await db
    .select({ listingId: listingFeatures.listingId, endsAt: listingFeatures.endsAt })
    .from(listingFeatures)
    .where(and(eq(listingFeatures.status, "paid"), inArray(listingFeatures.listingId, listingIds), lte(listingFeatures.startsAt, now), gt(listingFeatures.endsAt, now)));
  const map = new Map<number, Date>();
  for (const r of rows) if (r.endsAt && (!map.has(r.listingId) || map.get(r.listingId)! < r.endsAt)) map.set(r.listingId, r.endsAt);
  return map;
}

/** When a room's featured time ends (including time already bought ahead), or null. */
export async function featuredUntil(db: Database, listingId: number, now: Date = new Date()) {
  const [row] = await db
    .select({ endsAt: listingFeatures.endsAt })
    .from(listingFeatures)
    .where(and(eq(listingFeatures.listingId, listingId), eq(listingFeatures.status, "paid"), gt(listingFeatures.endsAt, now)))
    .orderBy(desc(listingFeatures.endsAt))
    .limit(1);
  return row?.endsAt ?? null;
}

export async function hostFeatureOrders(db: Database, hostId: string) {
  return db
    .select({ feature: listingFeatures, title: listings.title })
    .from(listingFeatures)
    .innerJoin(listings, eq(listings.id, listingFeatures.listingId))
    .where(and(eq(listingFeatures.hostId, hostId), eq(listingFeatures.status, "paid")))
    .orderBy(desc(listingFeatures.paidAt))
    .limit(50);
}

/**
 * Which featured rooms take the top slots. When more rooms are featured than there
 * are slots, they take turns: the order rotates each day so every buyer gets seen.
 */
export function pickFeatured<T extends { listing: { id: number } }>(matching: T[], featured: Map<number, Date>, day: number): T[] {
  const candidates = matching.filter((r) => featured.has(r.listing.id)).sort((a, b) => a.listing.id - b.listing.id);
  if (candidates.length <= FEATURED_SLOTS) return candidates;
  const start = day % candidates.length;
  return [...candidates.slice(start), ...candidates.slice(0, start)].slice(0, FEATURED_SLOTS);
}

// ---- Paying (Stripe Checkout on StudyNest's own account, test mode) ----

type Checkout = import("./checkout").FeatureCheckout;

/** Makes the order and a Stripe payment page for it. Returns the page's address. */
export async function startFeatureCheckout(db: Database, checkout: Checkout, input: { hostId: string; listingId: number; weeks: number; baseUrl: string; now?: Date }) {
  const order = await orderFeature(db, input);
  const [l] = await db.select({ title: listings.title, town: listings.town }).from(listings).where(eq(listings.id, input.listingId));
  const back = `${input.baseUrl}/host/listings/${input.listingId}`;
  const session = await checkout.create({
    featureId: order.id,
    amountCents: order.amountCents,
    name: `Featured room for ${order.weeks} week${order.weeks === 1 ? "" : "s"}: ${l?.title ?? "Room"}${l?.town ? `, ${l.town}` : ""}`,
    successUrl: `${back}/featured?order=${order.id}&session={CHECKOUT_SESSION_ID}`,
    cancelUrl: `${back}?featured=cancelled#featured`,
  });
  if (!session.url) throw new FeatureError("Stripe didn't return a payment page. Please try again.");
  await attachCheckout(db, order.id, session.id);
  return session.url;
}

/** Asks Stripe whether the order was paid and records it once. Trusts only Stripe. */
export async function confirmFeature(db: Database, checkout: Checkout, input: { hostId: string; featureId: number; sessionId: string; now?: Date }) {
  const [f] = await db.select().from(listingFeatures).where(eq(listingFeatures.id, input.featureId));
  if (!f || f.hostId !== input.hostId) throw new FeatureError("That order isn't one of yours.");
  if (f.status === "paid") return f;
  if (f.checkoutSessionId !== input.sessionId) throw new FeatureError("That payment doesn't match this order.");
  const session = await checkout.retrieve(input.sessionId);
  if (!session.paid || session.featureId !== f.id || session.amountCents !== f.amountCents) return null;
  return markFeaturePaid(db, f.id, input.now);
}
