// Auto-approval of rooms (D-028, agreed with Hayden 11 Dec 2026).
// A room sent for review goes live by itself only when every check below passes.
// Anything unusual stays with staff, and staff spot-check a share of automatic approvals.
// New hosts are never approved automatically: a person always checks them first.
import { needsShortStayRegistration, shortStayRule } from "@/lib/state-rules";
import { and, count, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { auditLog, listingPhotos, listings, platformSettings, users } from "@/db/schema";
import { screenMessage } from "@/modules/messaging/contact-details";
import { assertApprovedHost, assertPoliceChecks, getPlatformSetting } from "./listings";

export const MIN_PHOTOS_FOR_AUTO = 3;
/** The price must sit between half and double the middle price of live rooms in the same town (when there are at least 3). */
const PRICE_LOW = 0.5;
const PRICE_HIGH = 2;
const SYSTEM = "system:auto-approval";
/** Wording that often appears in rental scams. A match never rejects a room; it sends it to a person. */
export const SCAM_WORDS =
  /\b(western union|moneygram|gift ?cards?|bitcoin|crypto|usdt|wire (the )?(money|deposit)|deposit (before|prior to) (viewing|inspection)|pay (before|prior to) (viewing|inspection)|i('| a)?m (currently )?(overseas|abroad|out of the country)|keys? (will be )?(sent|posted|mailed)|no inspections?|cash only|whats ?app|telegram)\b/i;

export type AutoCheck = { passed: boolean; reasons: string[] };

/** Every reason this room can't be approved automatically. Empty means all checks pass. */
export async function autoApprovalChecks(db: Database, listingId: number): Promise<AutoCheck> {
  const [l] = await db.select().from(listings).where(eq(listings.id, listingId));
  if (!l) return { passed: false, reasons: ["The listing no longer exists."] };
  const reasons: string[] = [];

  if (l.status !== "submitted") reasons.push("It isn't waiting for review.");
  await assertApprovedHost(db, l.hostId).catch(() => reasons.push("The host isn't approved."));
  await assertPoliceChecks(db, l.hostId).catch((e: Error) => reasons.push(e.message));

  // Staff asked for changes or turned it down before: a person looks again.
  const [history] = await db
    .select({ n: count() })
    .from(auditLog)
    .where(and(eq(auditLog.entityType, "listing"), eq(auditLog.entityId, String(listingId)), inArray(auditLog.action, ["listing.changes_requested", "listing.rejected"])));
  if ((history?.n ?? 0) > 0) reasons.push("Staff asked for changes to this room before.");

  const [photos] = await db.select({ n: count() }).from(listingPhotos).where(eq(listingPhotos.listingId, listingId));
  if ((photos?.n ?? 0) < MIN_PHOTOS_FOR_AUTO) reasons.push(`It has fewer than ${MIN_PHOTOS_FOR_AUTO} photos.`);

  if (l.latitude === null || l.longitude === null) reasons.push("The address wasn't found on the map.");

  const texts = [l.title, l.description, l.houseRules, l.otherCharges, l.nearby].filter((t): t is string => Boolean(t));
  if (texts.some((t) => screenMessage(t).masked)) reasons.push("The text may contain contact details, links or swearing.");

  if (l.weeklyPriceCents !== null && l.town) {
    const [m] = await db.execute<{ median: number | null; n: number }>(sql`
      select percentile_cont(0.5) within group (order by weekly_price_cents) as median, count(*)::int as n
      from listings where status = 'approved' and lower(town) = lower(${l.town}) and id <> ${listingId} and weekly_price_cents is not null`);
    const median = m?.median === null || m?.median === undefined ? null : Number(m.median);
    if (median !== null && Number(m!.n) >= 3 && (l.weeklyPriceCents < median * PRICE_LOW || l.weeklyPriceCents > median * PRICE_HIGH)) {
      reasons.push("The price is far from other rooms in the same town.");
    }
  }

  // ---- Who the host is and how they've behaved ----
  const [risk] = await db.execute<{
    problems: number; reports: number; live_rooms: number; rejected: number; low_reviews: number; hidden_reviews: number; reopened: number; account_days: number;
  }>(sql`
    select
      (select count(*)::int from booking_issues i join bookings b on b.id = i.booking_id where b.host_id = ${l.hostId} and i.status = 'open') as problems,
      (select count(*)::int from message_reports r join messages m on m.id = r.message_id where m.sender_id = ${l.hostId} and r.status = 'open') as reports,
      (select count(*)::int from listings where host_id = ${l.hostId} and id <> ${listingId} and (status in ('approved', 'paused') or reviewed_by is not null and status = 'archived')) as live_rooms,
      (select count(*)::int from audit_log a join listings o on a.entity_id = o.id::text
        where a.entity_type = 'listing' and o.host_id = ${l.hostId} and a.action = 'listing.rejected') as rejected,
      (select count(*)::int from reviews where subject_id = ${l.hostId} and rating <= 2 and hidden_at is null) as low_reviews,
      (select count(*)::int from reviews where author_id = ${l.hostId} and hidden_at is not null) as hidden_reviews,
      (select count(*)::int from audit_log where entity_type = 'listing' and entity_id = ${String(listingId)} and action = 'listing.reopened'
        and occurred_at > now() - interval '30 days') as reopened,
      (select floor(extract(epoch from (now() - created_at)) / 86400)::int from users where id = ${l.hostId}) as account_days`);
  const n = (k: keyof NonNullable<typeof risk>) => Number(risk?.[k] ?? 0);
  if (n("live_rooms") === 0) reasons.push("It's the host's first room, so a person checks it.");
  if (n("account_days") < 14) reasons.push("The host's account is less than 2 weeks old.");
  if (n("problems") > 0) reasons.push("The host has an open problem report.");
  if (n("reports") > 0) reasons.push("A message from the host has been reported.");
  if (n("rejected") > 0) reasons.push("Another room from this host was turned down before.");
  if (n("low_reviews") > 0) reasons.push("The host has a review of 2 stars or less.");
  if (n("hidden_reviews") > 0) reasons.push("Staff have hidden a review written by this host.");
  if (n("reopened") >= 3) reasons.push("The room has been changed and re-sent several times this month.");

  // ---- Signs of a scam or a copied listing ----
  if (texts.some((t) => SCAM_WORDS.test(t))) reasons.push("The text uses wording common in rental scams (for example payment before viewing).");
  if (l.description && l.description.length >= 80) {
    const [copy] = await db.execute<{ n: number }>(sql`
      select count(*)::int as n from listings
      where host_id <> ${l.hostId} and status <> 'draft' and lower(regexp_replace(description, '\\s+', ' ', 'g')) = lower(regexp_replace(${l.description}, '\\s+', ' ', 'g'))`);
    if (Number(copy?.n ?? 0) > 0) reasons.push("The description matches another host's listing word for word.");
  }
  if (l.streetAddress && l.postcode) {
    const [same] = await db.execute<{ n: number }>(sql`
      select count(*)::int as n from listings
      where host_id <> ${l.hostId} and status <> 'archived' and postcode = ${l.postcode}
        and lower(regexp_replace(street_address, '[^a-z0-9]', '', 'gi')) = lower(regexp_replace(${l.streetAddress}, '[^a-z0-9]', '', 'gi'))`);
    if (Number(same?.n ?? 0) > 0) reasons.push("Another host has listed the same address.");
  }
  const [reused] = await db.execute<{ n: number }>(sql`
    select count(*)::int as n from listing_photos mine
    join listing_photos other on other.sha256 = mine.sha256 and other.listing_id <> mine.listing_id
    join listings ol on ol.id = other.listing_id
    where mine.listing_id = ${listingId} and mine.sha256 is not null and ol.host_id <> ${l.hostId}`);
  if (Number(reused?.n ?? 0) > 0) reasons.push("A photo is the same as one on another host's listing.");

  // Stays of 3 months or less need the NSW short-term rental number (D-022).
  if ((l.minWeeks === null || l.minWeeks <= 13) && !l.straNumber && needsShortStayRegistration(l.postcode)) reasons.push(`Short stays are possible but there's no ${shortStayRule(l.postcode)!.label}.`);

  return { passed: reasons.length === 0, reasons };
}

export type AutoResult = { approved: false } | { approved: true; spotCheck: boolean; email: string; name: string; title: string };

/**
 * Approves the room if auto-approval is switched on and every check passes.
 * `pick` decides spot checks (0 to 1); tests pass a fixed value.
 */
export async function tryAutoApprove(db: Database, listingId: number, now = new Date(), pick = Math.random()): Promise<AutoResult> {
  if ((await getPlatformSetting(db, "auto_approve_rooms", now)) !== 1) return { approved: false };
  const check = await autoApprovalChecks(db, listingId);
  if (!check.passed) return { approved: false };
  const percent = await getPlatformSetting(db, "auto_approve_spot_check_percent", now);
  const spotCheck = pick * 100 < percent;
  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(listings)
      .set({
        status: "approved",
        reviewedAt: now,
        reviewedBy: null,
        reviewNote: null,
        confirmedAt: now,
        autoApprovedAt: now,
        spotCheckPending: spotCheck,
        updatedAt: now,
      })
      // Only if nothing changed since the checks ran.
      .where(and(eq(listings.id, listingId), eq(listings.status, "submitted")))
      .returning({ hostId: listings.hostId, title: listings.title });
    if (!updated) return { approved: false as const };
    await tx.insert(auditLog).values({
      actorUserId: null,
      action: "listing.auto_approved",
      entityType: "listing",
      entityId: String(listingId),
      details: { by: SYSTEM, spotCheck },
    });
    const [host] = await tx.select({ email: users.email, name: users.name }).from(users).where(eq(users.id, updated.hostId));
    return { approved: true as const, spotCheck, email: host!.email, name: host!.name, title: updated.title ?? "your listing" };
  });
}

/** Staff finish a spot check on a room that went live automatically. */
export async function finishSpotCheck(db: Database, listingId: number, actorId: string) {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .update(listings)
      .set({ spotCheckPending: false })
      .where(and(eq(listings.id, listingId), eq(listings.spotCheckPending, true)))
      .returning({ id: listings.id });
    if (!row) return;
    await tx.insert(auditLog).values({ actorUserId: actorId, action: "listing.spot_checked", entityType: "listing", entityId: String(listingId) });
  });
}

/** A spot check found a problem: the room comes off search and goes back to the host with a note. */
export async function spotCheckRequestChanges(db: Database, listingId: number, actorId: string, note: string, now = new Date()) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(listings)
      .set({ status: "changes_requested", spotCheckPending: false, reviewedAt: now, reviewedBy: actorId, reviewNote: note, updatedAt: now })
      .where(and(eq(listings.id, listingId), eq(listings.status, "approved"), sql`${listings.autoApprovedAt} is not null`))
      .returning({ hostId: listings.hostId, title: listings.title });
    if (!row) return null;
    await tx.insert(auditLog).values({ actorUserId: actorId, action: "listing.changes_requested", entityType: "listing", entityId: String(listingId), details: { note, after: "spot check" } });
    const [host] = await tx.select({ email: users.email, name: users.name }).from(users).where(eq(users.id, row.hostId));
    return { email: host!.email, name: host!.name, title: row.title ?? "your listing" };
  });
}

export const autoApprovalSettingsSchema = z.object({
  enabled: z.enum(["on", "off"], { error: "Choose on or off." }),
  spotCheckPercent: z.coerce.number({ error: "Enter a number." }).int().min(0, "At least 0.").max(100, "At most 100."),
  reason: z.string().trim().min(5, "Give a short reason for the record.").max(500),
});

/** Admin switches auto-approval on or off and sets the spot-check share. New rows; history is never edited. */
export async function changeAutoApproval(db: Database, input: z.infer<typeof autoApprovalSettingsSchema> & { actorId: string }, now = new Date()) {
  await db.transaction(async (tx) => {
    const rows = await tx
      .insert(platformSettings)
      .values([
        { key: "auto_approve_rooms", value: input.enabled === "on" ? 1 : 0, effectiveFrom: now, reason: input.reason, createdBy: input.actorId },
        { key: "auto_approve_spot_check_percent", value: input.spotCheckPercent, effectiveFrom: now, reason: input.reason, createdBy: input.actorId },
      ])
      .returning({ id: platformSettings.id });
    await tx.insert(auditLog).values({
      actorUserId: input.actorId,
      action: "setting.changed",
      entityType: "platform_setting",
      entityId: String(rows[0]!.id),
      details: { key: "auto_approval", enabled: input.enabled, spotCheckPercent: input.spotCheckPercent },
    });
  });
}
