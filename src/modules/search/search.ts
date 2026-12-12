// Finding rooms (milestone 19) and matching them to a student (milestone 20).
// Only "live" rooms are ever shown: the listing is approved, the host is approved,
// and the host has a current clear police check (D-012, D-044). Students
// see the suburb, town and an approximate area, never the street address.
import { priceCheck, pricePool, type PriceBand } from "@/modules/pricing/price-check";
import { and, asc, desc, eq, gte, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import {
  accommodationType,
  campuses,
  hostBackgroundChecks,
  hostIdentitySessions,
  hostProfiles,
  identityChecks,
  listingPhotos,
  listings,
  profiles,
  propertyProofs,
  savedListings,
  studentProfiles,
} from "@/db/schema";
import { summariseChecks } from "@/modules/background-checks/background-checks";
import { ACCESS_OFFER, accessListSchema, unmetNeeds } from "@/modules/access/access";
import { approximateArea, type LatLng } from "@/modules/maps/maps";

import { fitsHousehold, type Gender, type Household } from "@/modules/accounts/gender-rules";

export type Listing = typeof listings.$inferSelect;
export type StudentProfile = typeof studentProfiles.$inferSelect;
export type Campus = typeof campuses.$inferSelect;

// ---- Filters ----

const optionalBool = z
  .string()
  .optional()
  .transform((v) => (v === "1" || v === "yes" ? true : undefined));

const optionalId = z
  .string()
  .optional()
  .transform((v) => (v && /^\d{1,12}$/.test(v) ? Number(v) : undefined));

export const SORTS = ["match", "price", "newest", "distance"] as const;
export type Sort = (typeof SORTS)[number];

/** Search filters from the URL. Anything invalid is quietly ignored, never an error page. */
export const filtersSchema = z.object({
  town: z.string().trim().max(80).optional().transform((v) => v || undefined),
  campus: optionalId,
  maxPrice: z
    .string()
    .optional()
    .transform((v) => (v && /^\d{2,4}$/.test(v) ? Number(v) * 100 : undefined)),
  type: z
    .union([z.string(), z.array(z.string())])
    .optional()
    .transform((v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]))
    .transform((v) => v.filter((t): t is (typeof accommodationType.enumValues)[number] => (accommodationType.enumValues as readonly string[]).includes(t))),
  moveIn: z
    .string()
    .optional()
    .transform((v) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : undefined)),
  weeks: z
    .string()
    .optional()
    .transform((v) => (v && /^\d{1,3}$/.test(v) && Number(v) >= 1 && Number(v) <= 104 ? Number(v) : undefined)),
  bills: optionalBool,
  furnished: optionalBool,
  pets: optionalBool,
  smoking: optionalBool,
  parking: optionalBool,
  bathroom: optionalBool,
  access: accessListSchema,
  sort: z
    .string()
    .optional()
    .transform((v) => (SORTS as readonly string[]).includes(v ?? "") ? (v as Sort) : undefined),
});
export type Filters = Partial<z.infer<typeof filtersSchema>> & { type: z.infer<typeof filtersSchema>["type"] };
const LIST_PARAMS = ["type", "access"];

export function parseFilters(params: Record<string, string | string[] | undefined>): Filters {
  const clean: Record<string, string | string[] | undefined> = {};
  for (const [k, v] of Object.entries(params)) clean[k] = LIST_PARAMS.includes(k) ? v : Array.isArray(v) ? v[0] : v;
  const parsed = filtersSchema.safeParse(clean);
  return parsed.success ? parsed.data : { type: [] };
}

/** A student's saved needs as starting filters, so search opens on what fits them. */
export function filtersFromProfile(s: StudentProfile | null, campus: Campus | null): Filters {
  if (!s) return { type: [] };
  return {
    town: s.preferredTown ?? campus?.town ?? undefined,
    campus: campus?.id,
    maxPrice: s.budgetMaxCents ?? undefined,
    type: s.accommodationTypes ?? [],
    moveIn: s.moveInFrom ?? undefined,
    weeks: s.stayWeeks ?? undefined,
    pets: s.pet ? true : undefined,
    smoking: s.smokes ? true : undefined,
    parking: s.needsParking ? true : undefined,
    bathroom: s.needsPrivateBathroom ? true : undefined,
    furnished: s.needsFurnished ? true : undefined,
    bills: undefined,
    sort: "match",
  };
}

// ---- Distance ----

/** Straight-line distance in kilometres (haversine). Labelled "straight line" wherever shown. */
export function distanceKm(a: LatLng, b: LatLng): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

/**
 * Distance from the APPROXIMATE area, not the home itself, so the number can't be
 * used to work out the exact address. Rounded to the nearest 0.5 km.
 */
export function campusDistanceKm(l: Pick<Listing, "latitude" | "longitude">, campus: Pick<Campus, "latitude" | "longitude"> | null) {
  if (l.latitude == null || l.longitude == null || campus?.latitude == null || campus.longitude == null) return null;
  const area = approximateArea({ lat: l.latitude, lng: l.longitude });
  return Math.max(0.5, Math.round(distanceKm(area, { lat: campus.latitude, lng: campus.longitude }) * 2) / 2);
}

// ---- Matching (M20) ----

export type MatchResult = { score: number; good: string[]; check: string[] };

const aud = (cents: number) => `$${Math.round(cents / 100)}`;
const addDays = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/**
 * How well a room fits a student, with plain reasons. Every point comes from a rule
 * written here: no hidden factors, nothing about the student's background.
 */
export function matchListing(s: StudentProfile | null, l: Listing, distance: number | null): MatchResult | null {
  if (!s) return null;
  let got = 0;
  let max = 0;
  const good: string[] = [];
  const check: string[] = [];
  const rule = (weight: number, ok: boolean | null, yes: string | null, no: string | null) => {
    if (ok === null) return; // not enough information on either side: doesn't count
    max += weight;
    if (ok) {
      got += weight;
      if (yes) good.push(yes);
    } else if (no) check.push(no);
  };

  if (s.budgetMaxCents && l.weeklyPriceCents) {
    const over = l.weeklyPriceCents - s.budgetMaxCents;
    if (over <= 0) rule(30, true, `Within your budget (${aud(l.weeklyPriceCents)} a week${l.billsIncluded ? ", bills included" : ""})`, null);
    else if (over <= s.budgetMaxCents * 0.1) {
      max += 30;
      got += 12;
      check.push(`${aud(over)} a week over your budget`);
    } else rule(30, false, null, `${aud(over)} a week over your budget`);
  }
  if (s.moveInFrom) {
    const fromOk = !l.availableFrom || l.availableFrom <= addDays(s.moveInFrom, 14);
    const toOk = !l.availableTo || !s.stayWeeks || l.availableTo >= addDays(s.moveInFrom, s.stayWeeks * 7 - 14);
    rule(20, fromOk && toOk, "Available when you need it", !fromOk ? `Available from ${l.availableFrom}` : `Only available until ${l.availableTo}`);
  }
  if (s.stayWeeks) {
    const ok = (!l.minWeeks || s.stayWeeks >= l.minWeeks) && (!l.maxWeeks || s.stayWeeks <= l.maxWeeks);
    rule(15, ok, "Suits your length of stay", l.minWeeks && s.stayWeeks < l.minWeeks ? `Minimum stay is ${l.minWeeks} weeks` : `Maximum stay is ${l.maxWeeks} weeks`);
  }
  if (s.accommodationTypes?.length && l.accommodationType) rule(10, s.accommodationTypes.includes(l.accommodationType), "The type of place you want", "Not a type of place you chose");
  if (distance !== null) {
    if (distance <= 5) rule(15, true, `About ${distance} km from your campus (straight line)`, null);
    else if (distance <= 15) {
      max += 15;
      got += 8;
      good.push(`About ${distance} km from your campus (straight line)`);
    } else rule(15, false, null, `About ${distance} km from your campus (straight line)`);
  }
  if (s.needsParking) rule(5, l.parking == null ? null : l.parking !== "none", "Parking available", "No parking");
  if (s.needsPrivateBathroom) rule(5, l.bathroom == null ? null : l.bathroom !== "shared", "Your own bathroom", "Shared bathroom");
  if (s.needsFurnished) rule(5, l.furnishing == null ? null : l.furnishing !== "unfurnished", "Furnished", "Unfurnished");
  if (s.smokes != null && l.smokingAllowed != null && s.smokes) rule(10, l.smokingAllowed, "Smoking allowed", "No smoking at this home");
  if (s.pet && l.petsAllowed != null) rule(10, l.petsAllowed, "Pets welcome", "No pets at this home");
  // Access needs weigh heavily: a home that can't be used isn't a match. An assistance
  // animal is matched only against "assistance animals welcome", never against pets.
  if (s.accessNeeds?.length) {
    const missing = unmetNeeds(s.accessNeeds, l.accessFeatures);
    rule(20, missing.length === 0, "Has the access features you need", `Not listed: ${missing.map((m) => ACCESS_OFFER[m].toLowerCase()).join(", ")}`);
  }
  if (max === 0) return null;
  return { score: Math.round((got / max) * 100), good, check };
}

// ---- Live listings ----

/** The household police check state per host, for deciding what's live right now. */
async function hostsWithClearChecks(db: Database, hosts: { id: string; adults: number | null }[]) {
  if (!hosts.length) return new Set<string>();
  const rows = await db
    .select({
      hostId: hostBackgroundChecks.hostId,
      status: hostBackgroundChecks.status,
      subjectIsHost: hostBackgroundChecks.subjectIsHost,
      subjectName: hostBackgroundChecks.subjectName,
      expiresOn: hostBackgroundChecks.expiresOn,
    })
    .from(hostBackgroundChecks)
    .where(inArray(hostBackgroundChecks.hostId, hosts.map((h) => h.id)));
  const clear = new Set<string>();
  for (const h of hosts) {
    if (summariseChecks(rows.filter((r) => r.hostId === h.id), h.adults).state === "clear") clear.add(h.id);
  }
  return clear;
}

const liveWhere = and(eq(listings.status, "approved"), eq(hostProfiles.status, "approved"));

export type SearchResult = {
  listing: Listing;
  hostFirstName: string | null;
  coverPhotoId: number | null;
  /** Up to the first 3 photos, for the card's quick carousel. */
  previewPhotoIds: number[];
  photoCount: number;
  /** Price check band (D-051), when there are enough similar rooms to compare. */
  priceBand: PriceBand | null;
  distanceKm: number | null;
  match: MatchResult | null;
  saved: boolean;
  /** The host's household rule (D-055). Gender itself is never returned. */
  household: Household;
};

export async function searchListings(
  db: Database,
  f: Filters,
  opts: {
    student?: StudentProfile | null;
    campus?: Campus | null;
    viewerId?: string | null;
    limit?: number;
    /** A signed-in student's gender (D-055): homes they can't apply for are left out. Undefined = show all. */
    viewerGender?: Gender | null;
  } = {},
): Promise<SearchResult[]> {
  const conditions = [liveWhere];
  if (f.town) conditions.push(sql`lower(${listings.town}) = lower(${f.town})`);
  if (f.maxPrice) conditions.push(lte(listings.weeklyPriceCents, f.maxPrice));
  if (f.type.length) conditions.push(inArray(listings.accommodationType, f.type));
  if (f.moveIn) {
    conditions.push(or(isNull(listings.availableFrom), lte(listings.availableFrom, addDays(f.moveIn, 14)))!);
    conditions.push(or(isNull(listings.availableTo), gte(listings.availableTo, f.moveIn))!);
  }
  if (f.weeks) {
    conditions.push(or(isNull(listings.minWeeks), lte(listings.minWeeks, f.weeks))!);
    conditions.push(or(isNull(listings.maxWeeks), gte(listings.maxWeeks, f.weeks))!);
  }
  if (f.bills) conditions.push(eq(listings.billsIncluded, true));
  if (f.furnished) conditions.push(ne(listings.furnishing, "unfurnished"));
  if (f.pets) conditions.push(eq(listings.petsAllowed, true));
  if (f.smoking) conditions.push(eq(listings.smokingAllowed, true));
  if (f.parking) conditions.push(ne(listings.parking, "none"));
  if (f.bathroom) conditions.push(ne(listings.bathroom, "shared"));
  if (f.access?.length) conditions.push(sql`${listings.accessFeatures} @> array[${sql.join(f.access.map((a) => sql`${a}`), sql`, `)}]::access_feature[]`);

  const rows = await db
    .select({ listing: listings, adults: hostProfiles.adultsInHome, household: hostProfiles.householdGender, hostFirstName: sql<string | null>`coalesce(${hostProfiles.organisationName}, ${profiles.givenName})` })
    .from(listings)
    .innerJoin(hostProfiles, eq(hostProfiles.userId, listings.hostId))
    .leftJoin(profiles, eq(profiles.userId, listings.hostId))
    .where(and(...conditions))
    .orderBy(desc(listings.confirmedAt), desc(listings.id))
    .limit(500);

  const clear = await hostsWithClearChecks(db, [...new Map(rows.map((r) => [r.listing.hostId, { id: r.listing.hostId, adults: r.adults }])).values()]);
  const live = rows.filter((r) => clear.has(r.listing.hostId) && (opts.viewerGender === undefined || fitsHousehold(r.household, opts.viewerGender)));
  const ids = live.map((r) => r.listing.id);
  const photos = ids.length
    ? await db
        .select({ id: listingPhotos.id, listingId: listingPhotos.listingId })
        .from(listingPhotos)
        .where(inArray(listingPhotos.listingId, ids))
        .orderBy(asc(listingPhotos.position), asc(listingPhotos.id))
    : [];
  const savedIds = opts.viewerId && ids.length
    ? new Set((await db.select({ id: savedListings.listingId }).from(savedListings).where(and(eq(savedListings.userId, opts.viewerId), inArray(savedListings.listingId, ids)))).map((r) => r.id))
    : new Set<number>();

  const campus = f.campus ? (opts.campus?.id === f.campus ? opts.campus : ((await db.select().from(campuses).where(and(eq(campuses.id, f.campus), eq(campuses.active, true))))[0] ?? null)) : null;
  const pool = live.length ? await pricePool(db) : [];
  const results: SearchResult[] = live.map((r) => {
    const check = priceCheck(r.listing, pool);
    const mine = photos.filter((p) => p.listingId === r.listing.id);
    const distance = campusDistanceKm(r.listing, campus);
    return {
      listing: r.listing,
      hostFirstName: r.hostFirstName,
      coverPhotoId: mine[0]?.id ?? null,
      previewPhotoIds: mine.slice(0, 3).map((p) => p.id),
      photoCount: mine.length,
      priceBand: check.ok ? check.band : null,
      distanceKm: distance,
      match: matchListing(opts.student ?? null, r.listing, distance),
      saved: savedIds.has(r.listing.id),
      household: r.household,
    };
  });

  const sort: Sort = f.sort ?? (opts.student ? "match" : "newest");
  const byPrice = (a: SearchResult, b: SearchResult) => (a.listing.weeklyPriceCents ?? 1e9) - (b.listing.weeklyPriceCents ?? 1e9);
  const sorters: Record<Sort, (a: SearchResult, b: SearchResult) => number> = {
    match: (a, b) => (b.match?.score ?? -1) - (a.match?.score ?? -1) || byPrice(a, b),
    price: byPrice,
    newest: (a, b) => (b.listing.confirmedAt?.getTime() ?? 0) - (a.listing.confirmedAt?.getTime() ?? 0) || b.listing.id - a.listing.id,
    distance: (a, b) => (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9) || byPrice(a, b),
  };
  return results.sort(sorters[sort]).slice(0, opts.limit ?? 60);
}

/** One live listing for its public page, or null if it isn't live (or doesn't exist). */
export async function getLiveListing(db: Database, id: number) {
  const [row] = await db
    .select({
      listing: listings,
      adults: hostProfiles.adultsInHome,
      household: hostProfiles.householdGender,
      hostPronouns: profiles.pronouns,
      hostAbout: hostProfiles.about,
      hostPhotoApproved: hostProfiles.photoApprovedAt,
      hostPhotoKey: hostProfiles.photoKey,
      hostFirstName: sql<string | null>`coalesce(${hostProfiles.organisationName}, ${profiles.givenName})`,
      hostKind: hostProfiles.kind,
      hostSince: hostProfiles.reviewedAt,
    })
    .from(listings)
    .innerJoin(hostProfiles, eq(hostProfiles.userId, listings.hostId))
    .leftJoin(profiles, eq(profiles.userId, listings.hostId))
    .where(and(eq(listings.id, id), liveWhere));
  if (!row) return null;
  const clear = await hostsWithClearChecks(db, [{ id: row.listing.hostId, adults: row.adults }]);
  if (!clear.has(row.listing.hostId)) return null;
  const [photos, [stripeId], [staffId], [proof]] = await Promise.all([
    db.select({ id: listingPhotos.id, width: listingPhotos.width, height: listingPhotos.height }).from(listingPhotos).where(eq(listingPhotos.listingId, id)).orderBy(asc(listingPhotos.position), asc(listingPhotos.id)),
    db.select({ status: hostIdentitySessions.status }).from(hostIdentitySessions).where(and(eq(hostIdentitySessions.userId, row.listing.hostId), eq(hostIdentitySessions.status, "verified"))),
    db.select({ id: identityChecks.id }).from(identityChecks).where(eq(identityChecks.userId, row.listing.hostId)).limit(1),
    db.select({ id: propertyProofs.id }).from(propertyProofs).where(and(eq(propertyProofs.hostId, row.listing.hostId), eq(propertyProofs.status, "accepted"))).limit(1),
  ]);
  const l = row.listing;
  return {
    listing: l,
    household: row.household,
    photos,
    area: l.latitude != null && l.longitude != null ? approximateArea({ lat: l.latitude, lng: l.longitude }) : null,
    host: {
      id: l.hostId,
      firstName: row.hostFirstName,
      kind: row.hostKind,
      pronouns: row.hostPronouns,
      about: row.hostAbout,
      hasPhoto: !!(row.hostPhotoKey && row.hostPhotoApproved),
      idChecked: !!(stripeId || staffId),
      policeChecked: true,
      rightToHostChecked: !!proof,
      since: row.hostSince,
    },
  };
}

/** Whether a listing is live, for photo access by the public. */
export async function isListingLive(db: Database, id: number) {
  return (await getLiveListing(db, id)) !== null;
}

/** Whether a host has at least one live listing (their approved photo may then be shown). */
export async function hostHasLiveListing(db: Database, hostId: string) {
  const [row] = await db
    .select({ id: listings.id, adults: hostProfiles.adultsInHome })
    .from(listings)
    .innerJoin(hostProfiles, eq(hostProfiles.userId, listings.hostId))
    .where(and(eq(listings.hostId, hostId), liveWhere))
    .limit(1);
  if (!row) return false;
  return (await hostsWithClearChecks(db, [{ id: hostId, adults: row.adults }])).has(hostId);
}

// ---- Saved rooms ----

export async function setSaved(db: Database, userId: string, listingId: number, saved: boolean) {
  if (saved) {
    if (!(await isListingLive(db, listingId))) return false;
    await db.insert(savedListings).values({ userId, listingId }).onConflictDoNothing();
  } else {
    await db.delete(savedListings).where(and(eq(savedListings.userId, userId), eq(savedListings.listingId, listingId)));
  }
  return true;
}

export async function listSaved(db: Database, userId: string) {
  const rows = await db.select({ listingId: savedListings.listingId }).from(savedListings).where(eq(savedListings.userId, userId)).orderBy(desc(savedListings.createdAt));
  return rows.map((r) => r.listingId);
}

/** Towns with at least one live room, for the search box. */
export async function liveTowns(db: Database) {
  const rows = await db
    .selectDistinct({ town: listings.town })
    .from(listings)
    .innerJoin(hostProfiles, eq(hostProfiles.userId, listings.hostId))
    .where(liveWhere)
    .orderBy(asc(listings.town));
  return rows.map((r) => r.town).filter((t): t is string => !!t);
}
