// Room listings. An approved host drafts a listing, sends it for review, and staff
// approve it, ask for changes or reject it. Listings aren't public until the
// student side is built (Phase 3). The street address is private by design.
import { and, count, desc, eq, lte, ne, notInArray, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import {
  accommodationType,
  auditLog,
  bathroomType,
  furnishing,
  hostProfiles,
  kitchenAccess,
  listingPhotos,
  listings,
  listingStatus,
  parkingType,
  platformSettingKey,
  platformSettings,
  users,
} from "@/db/schema";
import type { Cents } from "@/lib/money";

export class ListingError extends Error {}

export type Listing = typeof listings.$inferSelect;
export type ListingStatus = (typeof listingStatus.enumValues)[number];
export type PlatformSettingKey = (typeof platformSettingKey.enumValues)[number];

// Hosts can change a listing while drafting, after staff ask for changes, or once
// it's approved or paused (which sends it back for review).
export const HOST_EDITABLE: ListingStatus[] = ["draft", "changes_requested", "approved", "paused"];
// Listings that count towards the host's room limit.
const INACTIVE: ListingStatus[] = ["rejected", "archived"];

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Db = Database | Tx;
async function audit(tx: Db, actorUserId: string, action: string, listingId: number, details?: Record<string, unknown>) {
  await tx.insert(auditLog).values({ actorUserId, action, entityType: "listing", entityId: String(listingId), details });
}

export async function getPlatformSetting(db: Db, key: PlatformSettingKey, at = new Date()): Promise<number> {
  const [row] = await db
    .select({ value: platformSettings.value })
    .from(platformSettings)
    .where(and(eq(platformSettings.key, key), lte(platformSettings.effectiveFrom, at)))
    .orderBy(desc(platformSettings.effectiveFrom))
    .limit(1);
  if (!row) throw new Error(`No ${key} setting is in force`);
  return row.value;
}

// ---- Form rules ----

const optionalText = (max: number) =>
  z.string().trim().max(max, `Please keep this under ${max} characters.`).optional().transform((v) => v || null);
const optionalEnum = <T extends [string, ...string[]]>(values: T) =>
  z.union([z.literal("").transform(() => null), z.enum(values)]).optional().transform((v) => v ?? null);
const optionalYesNo = z
  .enum(["", "yes", "no"])
  .optional()
  .transform((v) => (v === "yes" ? true : v === "no" ? false : null));
const optionalInt = (min: number, max: number, message: string) =>
  z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? Number(v) : null))
    .refine((v) => v === null || (Number.isInteger(v) && v >= min && v <= max), message);
const optionalDate = z
  .string()
  .trim()
  .optional()
  .transform((v) => v || null)
  .refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), "Choose a date.");

// "$250", "250.50", "1,200" -> cents. Whole dollars and cents only; no floats.
export function dollarsToCents(input: string): Cents | null {
  const clean = input.replace(/[$,\s]/g, "");
  const match = /^(\d{1,5})(?:\.(\d{1,2}))?$/.exec(clean);
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? "0").padEnd(2, "0"));
}

// Saving accepts a half-finished listing; every answer given must be valid.
export const listingDraftSchema = z
  .object({
    accommodationType: optionalEnum(accommodationType.enumValues),
    title: optionalText(80),
    description: optionalText(4000),
    streetAddress: optionalText(200),
    suburb: optionalText(80),
    town: optionalText(80),
    postcode: z.string().trim().optional().transform((v) => v || null).refine((v) => v === null || /^\d{4}$/.test(v), "Enter a 4-digit postcode."),
    studentPlaces: z.coerce.number().int().min(1, "At least 1.").max(10, "That's too many for one listing."),
    weeklyPrice: z
      .string()
      .trim()
      .optional()
      .transform((v, ctx) => {
        if (!v) return null;
        const cents = dollarsToCents(v);
        if (cents === null || cents < 5000 || cents > 200000) {
          ctx.addIssue({ code: "custom", message: "Enter a weekly price in dollars between $50 and $2,000, like 250." });
          return z.NEVER;
        }
        return cents;
      }),
    billsIncluded: optionalYesNo,
    otherCharges: optionalText(500),
    furnishing: optionalEnum(furnishing.enumValues),
    bathroom: optionalEnum(bathroomType.enumValues),
    kitchen: optionalEnum(kitchenAccess.enumValues),
    laundry: optionalYesNo,
    internet: optionalYesNo,
    parking: optionalEnum(parkingType.enumValues),
    availableFrom: optionalDate,
    availableTo: optionalDate,
    minWeeks: optionalInt(1, 104, "Enter a number of weeks from 1 to 104."),
    maxWeeks: optionalInt(1, 104, "Enter a number of weeks from 1 to 104."),
    petsAllowed: optionalYesNo,
    smokingAllowed: optionalYesNo,
    houseRules: optionalText(2000),
    accessibility: optionalText(1000),
    nearby: optionalText(1000),
  })
  .superRefine((v, ctx) => {
    if (v.minWeeks && v.maxWeeks && v.maxWeeks < v.minWeeks) {
      ctx.addIssue({ code: "custom", path: ["maxWeeks"], message: "The longest stay can't be shorter than the shortest." });
    }
    if (v.availableFrom && v.availableTo && v.availableTo <= v.availableFrom) {
      ctx.addIssue({ code: "custom", path: ["availableTo"], message: "The end date must be after the start date." });
    }
    if (v.streetAddress && v.description?.toLowerCase().includes(v.streetAddress.toLowerCase())) {
      ctx.addIssue({ code: "custom", path: ["description"], message: "Please leave your street address out of the description." });
    }
  });

type Draft = z.infer<typeof listingDraftSchema>;

// What must be answered before a listing can go to review, with the form's labels.
const REQUIRED: [keyof Listing, string][] = [
  ["accommodationType", "Type of place"],
  ["title", "Headline"],
  ["description", "Description"],
  ["streetAddress", "Street address"],
  ["suburb", "Suburb"],
  ["town", "Town"],
  ["postcode", "Postcode"],
  ["weeklyPriceCents", "Weekly price"],
  ["billsIncluded", "Bills included"],
  ["furnishing", "Furniture"],
  ["bathroom", "Bathroom"],
  ["kitchen", "Kitchen"],
  ["laundry", "Laundry"],
  ["internet", "Internet"],
  ["parking", "Parking"],
  ["availableFrom", "Available from"],
  ["minWeeks", "Shortest stay"],
  ["petsAllowed", "Pets"],
  ["smokingAllowed", "Smoking"],
];

export function missingAnswers(l: Listing, photos: number): string[] {
  const missing = REQUIRED.filter(([key]) => l[key] === null || l[key] === "").map(([, label]) => label);
  if (l.description && l.description.length < 80) missing.push("Description (at least 80 characters)");
  if (photos < 1) missing.push("At least one photo");
  return missing;
}

export type FieldErrors = Record<string, string>;
export type ListingSaveResult = { ok: true; reopened: boolean } | { ok: false; error: string; fieldErrors?: FieldErrors };

function toFieldErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) out[String(issue.path[0] ?? "form")] ??= issue.message;
  return out;
}

// ---- Host side ----

async function assertApprovedHost(tx: Db, hostId: string) {
  const [host] = await tx.select({ status: hostProfiles.status }).from(hostProfiles).where(eq(hostProfiles.userId, hostId));
  if (host?.status !== "approved") throw new ListingError("You can add rooms once our team has approved your hosting details.");
}

async function placesInUse(tx: Db, hostId: string, exceptId?: number) {
  const [row] = await tx
    .select({ total: sql<number>`coalesce(sum(${listings.studentPlaces}), 0)::int` })
    .from(listings)
    .where(and(eq(listings.hostId, hostId), notInArray(listings.status, INACTIVE), exceptId ? ne(listings.id, exceptId) : undefined));
  return row!.total;
}

async function assertWithinLimit(tx: Db, hostId: string, places: number, exceptId?: number) {
  const max = await getPlatformSetting(tx, "max_student_rooms_per_host");
  const used = await placesInUse(tx, hostId, exceptId);
  if (used + places > max) {
    throw new ListingError(
      `Each host can offer up to ${max} student places in total (you'd have ${used + places}). This keeps homes under the NSW boarding house rules.`,
    );
  }
}

export async function listHostListings(db: Database, hostId: string) {
  return db
    .select()
    .from(listings)
    .where(and(eq(listings.hostId, hostId), ne(listings.status, "archived")))
    .orderBy(desc(listings.createdAt));
}

export async function getHostListing(db: Db, hostId: string, id: number) {
  const [row] = await db.select().from(listings).where(and(eq(listings.id, id), eq(listings.hostId, hostId)));
  return row ?? null;
}

export async function createListing(db: Database, hostId: string): Promise<number> {
  return db.transaction(async (tx) => {
    await assertApprovedHost(tx, hostId);
    await assertWithinLimit(tx, hostId, 1);
    const [host] = await tx
      .select({ suburb: hostProfiles.suburb, town: hostProfiles.town, postcode: hostProfiles.postcode })
      .from(hostProfiles)
      .where(eq(hostProfiles.userId, hostId));
    const [row] = await tx.insert(listings).values({ hostId, ...host }).returning({ id: listings.id });
    await audit(tx, hostId, "listing.created", row!.id);
    return row!.id;
  });
}

async function lockOwned(tx: Tx, hostId: string, id: number) {
  const [row] = await tx.select().from(listings).where(and(eq(listings.id, id), eq(listings.hostId, hostId))).for("update");
  if (!row) throw new ListingError("That listing doesn't exist.");
  return row;
}

function draftToColumns(d: Draft) {
  const { weeklyPrice, ...rest } = d;
  return { ...rest, weeklyPriceCents: weeklyPrice };
}

export async function saveListing(db: Database, hostId: string, id: number, raw: Record<string, unknown>): Promise<ListingSaveResult> {
  const parsed = listingDraftSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Please check the highlighted answers.", fieldErrors: toFieldErrors(parsed.error) };
  try {
    return await db.transaction(async (tx) => {
      const current = await lockOwned(tx, hostId, id);
      if (!HOST_EDITABLE.includes(current.status)) {
        throw new ListingError(current.status === "submitted" ? "This listing is with our team for review, so it can't be changed right now." : "This listing can't be changed.");
      }
      await assertWithinLimit(tx, hostId, parsed.data.studentPlaces, id);
      // Changing a live listing sends it back for review, so students only ever see checked details.
      const reopened = current.status === "approved" || current.status === "paused";
      await tx
        .update(listings)
        .set({ ...draftToColumns(parsed.data), ...(reopened ? { status: "draft" as const } : {}), updatedAt: new Date() })
        .where(eq(listings.id, id));
      if (reopened) await audit(tx, hostId, "listing.reopened", id);
      return { ok: true as const, reopened };
    });
  } catch (error) {
    if (error instanceof ListingError) return { ok: false, error: error.message };
    throw error;
  }
}

export async function submitListing(db: Database, hostId: string, id: number, now = new Date()) {
  await db.transaction(async (tx) => {
    const l = await lockOwned(tx, hostId, id);
    if (l.status !== "draft" && l.status !== "changes_requested") throw new ListingError("This listing can't be sent for review right now.");
    await assertApprovedHost(tx, hostId);
    const [{ photos }] = await tx.select({ photos: count() }).from(listingPhotos).where(eq(listingPhotos.listingId, id));
    const missing = missingAnswers(l, photos);
    if (missing.length) throw new ListingError(`Please answer: ${missing.join(", ")}.`);
    await assertWithinLimit(tx, hostId, l.studentPlaces, id);
    await tx.update(listings).set({ status: "submitted", submittedAt: now, reviewNote: null, updatedAt: now }).where(eq(listings.id, id));
    await audit(tx, hostId, "listing.submitted", id);
  });
}

export async function setListingPaused(db: Database, hostId: string, id: number, paused: boolean) {
  await db.transaction(async (tx) => {
    const l = await lockOwned(tx, hostId, id);
    const from: ListingStatus = paused ? "approved" : "paused";
    if (l.status !== from) throw new ListingError(paused ? "Only approved listings can be paused." : "This listing isn't paused.");
    await tx.update(listings).set({ status: paused ? "paused" : "approved", updatedAt: new Date() }).where(eq(listings.id, id));
    await audit(tx, hostId, paused ? "listing.paused" : "listing.resumed", id);
  });
}

export async function archiveListing(db: Database, hostId: string, id: number) {
  await db.transaction(async (tx) => {
    const l = await lockOwned(tx, hostId, id);
    if (l.status === "archived") return;
    await tx.update(listings).set({ status: "archived", updatedAt: new Date() }).where(eq(listings.id, id));
    await audit(tx, hostId, "listing.archived", id);
  });
}

// ---- Staff review ----

export async function listListings(db: Database, status?: ListingStatus) {
  return db
    .select({
      id: listings.id,
      title: listings.title,
      status: listings.status,
      town: listings.town,
      suburb: listings.suburb,
      weeklyPriceCents: listings.weeklyPriceCents,
      submittedAt: listings.submittedAt,
      updatedAt: listings.updatedAt,
      hostName: users.name,
    })
    .from(listings)
    .innerJoin(users, eq(users.id, listings.hostId))
    .where(status ? eq(listings.status, status) : ne(listings.status, "archived"))
    .orderBy(sql`${listings.submittedAt} asc nulls last`, desc(listings.updatedAt))
    .limit(200);
}

export async function getListingForReview(db: Database, id: number) {
  const [row] = await db
    .select({ listing: listings, hostName: users.name, hostEmail: users.email, hostStatus: hostProfiles.status })
    .from(listings)
    .innerJoin(users, eq(users.id, listings.hostId))
    .leftJoin(hostProfiles, eq(hostProfiles.userId, listings.hostId))
    .where(eq(listings.id, id));
  return row ?? null;
}

export const listingReviewSchema = z
  .object({
    decision: z.enum(["approve", "request_changes", "reject"]),
    note: z.string().trim().max(2000).optional().transform((v) => v || null),
  })
  .refine((v) => v.decision === "approve" || v.note, { path: ["note"], message: "Add a note for the host explaining what to change or why." });

const DECISION_STATUS = { approve: "approved", request_changes: "changes_requested", reject: "rejected" } as const;

export async function reviewListing(
  db: Database,
  input: z.infer<typeof listingReviewSchema> & { id: number; actorId: string },
  now = new Date(),
) {
  return db.transaction(async (tx) => {
    const [l] = await tx.select().from(listings).where(eq(listings.id, input.id)).for("update");
    if (!l) throw new ListingError("That listing no longer exists.");
    if (l.hostId === input.actorId) throw new ListingError("Someone else must review your own listing.");
    if (l.status !== "submitted") throw new ListingError("Only listings sent for review can be reviewed.");
    if (input.decision === "approve") await assertApprovedHost(tx, l.hostId).catch(() => {
      throw new ListingError("The host isn't approved, so this listing can't be approved.");
    });
    const status = DECISION_STATUS[input.decision];
    await tx
      .update(listings)
      .set({ status, reviewedAt: now, reviewedBy: input.actorId, reviewNote: input.note, updatedAt: now })
      .where(eq(listings.id, input.id));
    await audit(tx, input.actorId, `listing.${status}`, input.id, input.note ? { note: input.note } : undefined);
    const [host] = await tx.select({ email: users.email, name: users.name }).from(users).where(eq(users.id, l.hostId));
    return { status, note: input.note, title: l.title ?? "your listing", email: host!.email, name: host!.name };
  });
}

// ---- Operating rules (admin) ----

export const roomLimitSchema = z.object({
  value: z.coerce.number({ error: "Enter a number." }).int().min(1, "At least 1.").max(20, "At most 20."),
  reason: z.string().trim().min(5, "Give a short reason for the record.").max(500),
});

// Takes effect straight away. A new row each time; history is never edited.
export async function changeRoomLimit(db: Database, input: z.infer<typeof roomLimitSchema> & { actorId: string }, now = new Date()) {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(platformSettings)
      .values({ key: "max_student_rooms_per_host", value: input.value, effectiveFrom: now, reason: input.reason, createdBy: input.actorId })
      .returning({ id: platformSettings.id });
    await tx.insert(auditLog).values({
      actorUserId: input.actorId,
      action: "setting.changed",
      entityType: "platform_setting",
      entityId: String(row!.id),
      details: { key: "max_student_rooms_per_host", value: input.value },
    });
  });
}
