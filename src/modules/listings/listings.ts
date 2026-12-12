// Room listings. An approved host drafts a listing, sends it for review, and staff
// approve it, ask for changes or reject it. Listings aren't public until the
// student side is built (Phase 3). The street address is private by design.
import { canHaveCurfew, curfewReasonable, GUESTS, TIME, type GuestsRule } from "./house-rules";
import { shortStayRule } from "@/lib/state-rules";
import { AU_STATES, stateFromPostcode, type AuState } from "@/lib/au-states";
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
import { assertChecksClear, BackgroundCheckError } from "@/modules/background-checks/background-checks";
import type { Cents } from "@/lib/money";
import { accessListSchema } from "@/modules/access/access";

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
const optionalTime = z
  .string()
  .trim()
  .optional()
  .transform((v) => v || null)
  .refine((v) => v === null || TIME.test(v), "Enter a time like 22:00.");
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
    quietFrom: optionalTime,
    quietTo: optionalTime,
    guests: optionalEnum(Object.keys(GUESTS) as [GuestsRule, ...GuestsRule[]]),
    curfew: optionalTime,
    accessibility: optionalText(1000),
    accessFeatures: accessListSchema.transform((v) => (v.length ? v : null)),
    nearby: optionalText(1000),
    straNumber: z
      .string()
      .trim()
      .toUpperCase()
      .optional()
      .transform((v) => v || null),
  })
  .superRefine((v, ctx) => {
    // Short-stay registration numbers depend on the room's state (D-039).
    if (v.straNumber) {
      const rule = shortStayRule(v.postcode);
      if (!rule) ctx.addIssue({ code: "custom", path: ["straNumber"], message: "Rooms in this state don't need a short-stay registration number. Leave it blank." });
      else if (!rule.pattern.test(v.straNumber)) ctx.addIssue({ code: "custom", path: ["straNumber"], message: rule.formatMessage });
    }
    if (!!v.quietFrom !== !!v.quietTo) {
      ctx.addIssue({ code: "custom", path: [v.quietFrom ? "quietTo" : "quietFrom"], message: "Give both a start and an end for quiet hours, or neither." });
    }
    if (v.curfew) {
      if (!canHaveCurfew(v.accommodationType)) ctx.addIssue({ code: "custom", path: ["curfew"], message: "Curfews are only for a room in your own home. Granny flat and self-contained tenants come and go as they like." });
      else if (!curfewReasonable(v.curfew)) ctx.addIssue({ code: "custom", path: ["curfew"], message: "A curfew must be 9pm or later (up to 2am). Students are adults." });
    }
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
export type ListingSaveResult =
  | { ok: true; reopened: boolean; liveUpdate: boolean }
  | { ok: false; error: string; fieldErrors?: FieldErrors };

function toFieldErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) out[String(issue.path[0] ?? "form")] ??= issue.message;
  return out;
}

// ---- Live edits and yearly check ----

// Changes our team must look at again before students see them: anything about
// where the place is, what it is, who it's for, or free text (which could hide
// contact details). Everything else (price, dates, amenities) updates a live
// listing straight away and is logged.
export const MATERIAL_FIELDS = [
  "accommodationType",
  "title",
  "description",
  "streetAddress",
  "suburb",
  "town",
  "postcode",
  "studentPlaces",
  "bathroom",
  "kitchen",
  "otherCharges",
  "houseRules",
  "curfew",
  "accessibility",
  "accessFeatures",
  "nearby",
  "straNumber",
] as const;

/** Column names whose value differs between the stored listing and the new answers. */
export function changedFields(current: Listing, next: Partial<Listing>): string[] {
  return Object.keys(next).filter((k) => {
    const a = current[k as keyof Listing];
    const b = next[k as keyof Listing];
    // Lists (access features) compare by content, in any order.
    if (Array.isArray(a) || Array.isArray(b)) return JSON.stringify([...((a as string[] | null) ?? [])].sort()) !== JSON.stringify([...((b as string[] | null) ?? [])].sort());
    return (a ?? null) !== (b ?? null);
  });
}

export const isMaterialChange = (fields: string[]) => fields.some((f) => (MATERIAL_FIELDS as readonly string[]).includes(f));

// Hosts confirm each live listing is still accurate once a year. The period is an
// operating rule rather than a commercial one, so it lives here.
export const RECONFIRM_DAYS = 365;
export const RECONFIRM_WARN_DAYS = 30;
const DAY = 86_400_000;

/** Whether a live listing needs its yearly check: "ok", "due_soon" (within 30 days) or "overdue". */
export function reconfirmState(l: Pick<Listing, "status" | "confirmedAt">, now = new Date()): "ok" | "due_soon" | "overdue" {
  if ((l.status !== "approved" && l.status !== "paused") || !l.confirmedAt) return "ok";
  const due = l.confirmedAt.getTime() + RECONFIRM_DAYS * DAY;
  if (now.getTime() >= due) return "overdue";
  return now.getTime() >= due - RECONFIRM_WARN_DAYS * DAY ? "due_soon" : "ok";
}

export function reconfirmDueDate(l: Pick<Listing, "confirmedAt">): Date | null {
  return l.confirmedAt ? new Date(l.confirmedAt.getTime() + RECONFIRM_DAYS * DAY) : null;
}

// ---- Host side ----

export async function assertApprovedHost(tx: Db, hostId: string) {
  const [host] = await tx.select({ status: hostProfiles.status }).from(hostProfiles).where(eq(hostProfiles.userId, hostId));
  if (host?.status !== "approved") throw new ListingError("You can add rooms once our team has approved your hosting details.");
}

// Agreed with Hayden 10 Dec 2026: no room goes live until the host (D-044; was every adult in the home)
// has a current clear police check.
export async function assertPoliceChecks(tx: Db, hostId: string) {
  const [host] = await tx.select({ adults: hostProfiles.adultsInHome }).from(hostProfiles).where(eq(hostProfiles.userId, hostId));
  try {
    await assertChecksClear(tx, hostId, host?.adults ?? null);
  } catch (error) {
    if (error instanceof BackgroundCheckError) throw new ListingError(error.message);
    throw error;
  }
}

async function placesInUse(tx: Db, hostId: string, exceptId?: number) {
  const [row] = await tx
    .select({ total: sql<number>`coalesce(sum(${listings.studentPlaces}), 0)::int` })
    .from(listings)
    .where(and(eq(listings.hostId, hostId), notInArray(listings.status, INACTIVE), exceptId ? ne(listings.id, exceptId) : undefined));
  return row!.total;
}

/**
 * How many student places a host may offer: the platform limit, unless staff set a
 * limit for this host (organisations, after checking a boarding house registration).
 */
/** The setting that caps student places per private host in each state (D-071). */
export const ROOM_LIMIT_KEY: Record<AuState, PlatformSettingKey> = {
  NSW: "max_student_rooms_per_host",
  VIC: "max_student_rooms_vic",
  QLD: "max_student_rooms_qld",
  SA: "max_student_rooms_sa",
  WA: "max_student_rooms_wa",
  TAS: "max_student_rooms_tas",
  ACT: "max_student_rooms_act",
  NT: "max_student_rooms_nt",
};

/** A host's own limit (set by staff for organisations), else their state's, else NSW's. */
export async function roomLimitFor(tx: Db, hostId: string): Promise<number> {
  const [h] = await tx.select({ limit: hostProfiles.roomLimit, postcode: hostProfiles.postcode }).from(hostProfiles).where(eq(hostProfiles.userId, hostId));
  if (h?.limit) return h.limit;
  const state = stateFromPostcode(h?.postcode) ?? "NSW";
  return getPlatformSetting(tx, ROOM_LIMIT_KEY[state]);
}

async function assertWithinLimit(tx: Db, hostId: string, places: number, exceptId?: number) {
  const max = await roomLimitFor(tx, hostId);
  const used = await placesInUse(tx, hostId, exceptId);
  if (used + places > max) {
    throw new ListingError(
      `Hosts in your area can offer up to ${max} student place${max === 1 ? "" : "s"} in total (you'd have ${used + places}). This keeps homes under your state's boarding or rooming house rules. Organisations: contact us to raise your limit once we have checked your registration.`,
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
      const next = draftToColumns(parsed.data);
      const live = current.status === "approved" || current.status === "paused";
      const fields = changedFields(current, next);
      if (live && fields.length === 0) return { ok: true as const, reopened: false, liveUpdate: false };
      // Material changes to a live listing go back to our team, so students only see checked
      // details. Minor ones (price, dates, amenities) apply straight away and are logged.
      const reopened = live && isMaterialChange(fields);
      const now = new Date();
      await tx
        .update(listings)
        .set({ ...next, ...(reopened ? { status: "draft" as const } : {}), ...(live ? { confirmedAt: now } : {}), updatedAt: now })
        .where(eq(listings.id, id));
      if (reopened) await audit(tx, hostId, "listing.reopened", id, { fields });
      else if (live) await audit(tx, hostId, "listing.updated_live", id, { fields });
      return { ok: true as const, reopened, liveUpdate: live && !reopened };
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

/** The host confirms a live listing is still accurate (the yearly check). */
export async function confirmListing(db: Database, hostId: string, id: number, now = new Date()) {
  await db.transaction(async (tx) => {
    const l = await lockOwned(tx, hostId, id);
    if (l.status !== "approved" && l.status !== "paused") throw new ListingError("Only live or paused listings need confirming.");
    await tx.update(listings).set({ confirmedAt: now, updatedAt: now }).where(eq(listings.id, id));
    await audit(tx, hostId, "listing.reconfirmed", id);
  });
}

// Fields copied when a host duplicates a listing. Never copies status, review notes or photos
// (photos belong to one listing; the copy starts as a draft that our team checks).
const COPY_FIELDS = [
  "accommodationType", "title", "description", "streetAddress", "suburb", "town", "postcode", "studentPlaces",
  "weeklyPriceCents", "billsIncluded", "otherCharges", "furnishing", "bathroom", "kitchen", "laundry", "internet",
  "parking", "availableFrom", "availableTo", "minWeeks", "maxWeeks", "petsAllowed", "smokingAllowed", "houseRules",
  "quietFrom", "quietTo", "guests", "curfew",
  "accessibility", "accessFeatures", "nearby", "straNumber",
] as const satisfies readonly (keyof Listing)[];

/** Copy a listing as a new draft, for a similar second room. Counts against the room limit. */
export async function duplicateListing(db: Database, hostId: string, id: number): Promise<number> {
  return db.transaction(async (tx) => {
    const l = await lockOwned(tx, hostId, id);
    if (l.status === "archived") throw new ListingError("That listing has been removed.");
    await assertApprovedHost(tx, hostId);
    await assertWithinLimit(tx, hostId, l.studentPlaces);
    const copy = Object.fromEntries(COPY_FIELDS.map((k) => [k, l[k]])) as Pick<Listing, (typeof COPY_FIELDS)[number]>;
    const title = l.title ? `${l.title} (copy)`.slice(0, 80) : null;
    const [row] = await tx.insert(listings).values({ ...copy, title, hostId }).returning({ id: listings.id });
    await audit(tx, hostId, "listing.duplicated", row!.id, { from: id });
    return row!.id;
  });
}

export async function setListingPaused(db: Database, hostId: string, id: number, paused: boolean) {
  await db.transaction(async (tx) => {
    const l = await lockOwned(tx, hostId, id);
    const from: ListingStatus = paused ? "approved" : "paused";
    if (l.status !== from) throw new ListingError(paused ? "Only approved listings can be paused." : "This listing isn't paused.");
    if (!paused) await assertPoliceChecks(tx, hostId);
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

export async function listListings(db: Database, status?: ListingStatus, spotChecksOnly = false) {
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
      confirmedAt: listings.confirmedAt,
      autoApprovedAt: listings.autoApprovedAt,
      spotCheckPending: listings.spotCheckPending,
      hostName: users.name,
    })
    .from(listings)
    .innerJoin(users, eq(users.id, listings.hostId))
    .where(spotChecksOnly ? eq(listings.spotCheckPending, true) : status ? eq(listings.status, status) : ne(listings.status, "archived"))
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
    if (input.decision === "approve") {
      await assertApprovedHost(tx, l.hostId).catch(() => {
        throw new ListingError("The host isn't approved, so this listing can't be approved.");
      });
      await assertPoliceChecks(tx, l.hostId);
    }
    const status = DECISION_STATUS[input.decision];
    await tx
      .update(listings)
      .set({
        status,
        reviewedAt: now,
        reviewedBy: input.actorId,
        reviewNote: input.note,
        updatedAt: now,
        ...(status === "approved" ? { confirmedAt: now } : {}),
      })
      .where(eq(listings.id, input.id));
    await audit(tx, input.actorId, `listing.${status}`, input.id, input.note ? { note: input.note } : undefined);
    const [host] = await tx.select({ email: users.email, name: users.name }).from(users).where(eq(users.id, l.hostId));
    return { status, note: input.note, title: l.title ?? "your listing", email: host!.email, name: host!.name };
  });
}

// ---- Operating rules (admin) ----

export const roomLimitSchema = z.object({
  state: z.enum(AU_STATES).default("NSW"),
  value: z.coerce.number({ error: "Enter a number." }).int().min(1, "At least 1.").max(20, "At most 20."),
  reason: z.string().trim().min(5, "Give a short reason for the record.").max(500),
});

// Takes effect straight away. A new row each time; history is never edited.
export async function changeRoomLimit(db: Database, input: z.infer<typeof roomLimitSchema> & { actorId: string }, now = new Date()) {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(platformSettings)
      .values({ key: ROOM_LIMIT_KEY[input.state], value: input.value, effectiveFrom: now, reason: input.reason, createdBy: input.actorId })
      .returning({ id: platformSettings.id });
    await tx.insert(auditLog).values({
      actorUserId: input.actorId,
      action: "setting.changed",
      entityType: "platform_setting",
      entityId: String(row!.id),
      details: { key: ROOM_LIMIT_KEY[input.state], state: input.state, value: input.value },
    });
  });
}
