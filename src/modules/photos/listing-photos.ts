// Listing photos: who may add, remove and see them. The image bytes go through
// processJpeg (checks it's a real JPEG, strips location metadata) before storage.
import { enforce } from "@/modules/security/limits";
import { isListingLive } from "@/modules/search/search";
import { createHash, randomUUID } from "node:crypto";
import { and, asc, count, eq, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { auditLog, listingPhotos, listings } from "@/db/schema";
import { ListingError } from "@/modules/listings/listings";
import type { Role } from "@/modules/auth/roles";
import { ImageError, processJpeg } from "./jpeg";
import type { PhotoStore } from "./store";

export const MAX_PHOTOS = 12;
export const MAX_PHOTO_BYTES = 1_500_000;
const MIN_SIDE = 400;

export type ListingPhoto = typeof listingPhotos.$inferSelect;

export async function listPhotos(db: Database, listingId: number) {
  return db.select().from(listingPhotos).where(eq(listingPhotos.listingId, listingId)).orderBy(asc(listingPhotos.position), asc(listingPhotos.id));
}

export async function photoCount(db: Database, listingId: number) {
  const [row] = await db.select({ n: count() }).from(listingPhotos).where(eq(listingPhotos.listingId, listingId));
  return row!.n;
}

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

// Same rule as editing the listing: a change to a live listing sends it back to review.
async function lockEditableListing(tx: Tx, hostId: string, listingId: number) {
  const [l] = await tx.select({ status: listings.status }).from(listings).where(and(eq(listings.id, listingId), eq(listings.hostId, hostId))).for("update");
  if (!l) throw new ListingError("That listing doesn't exist.");
  if (l.status === "submitted") throw new ListingError("This listing is with our team for review, so photos can't be changed right now.");
  if (l.status === "rejected" || l.status === "archived") throw new ListingError("This listing can't be changed.");
  if (l.status === "approved" || l.status === "paused") {
    await tx.update(listings).set({ status: "draft", updatedAt: new Date() }).where(eq(listings.id, listingId));
    await tx.insert(auditLog).values({ actorUserId: hostId, action: "listing.reopened", entityType: "listing", entityId: String(listingId) });
  }
}

export async function addListingPhoto(db: Database, store: PhotoStore, hostId: string, listingId: number, upload: Uint8Array) {
  await enforce(db, "upload", hostId, (m) => new ListingError(m));
  if (upload.length > MAX_PHOTO_BYTES) throw new ListingError("That photo is too large. Please choose a smaller one.");
  let image;
  try {
    image = processJpeg(upload);
  } catch (error) {
    if (error instanceof ImageError) throw new ListingError(error.message);
    throw error;
  }
  if (Math.min(image.width, image.height) < MIN_SIDE) throw new ListingError(`Photos need to be at least ${MIN_SIDE} pixels on each side.`);
  const key = `listings/${listingId}/${randomUUID()}.jpg`;
  // Store the file first; if saving the record then fails, remove the file again.
  await db.transaction(async (tx) => {
    await lockEditableListing(tx, hostId, listingId);
    const [{ n, next }] = await tx
      .select({ n: count(), next: sql<number>`coalesce(max(${listingPhotos.position}) + 1, 0)::int` })
      .from(listingPhotos)
      .where(eq(listingPhotos.listingId, listingId));
    if (n >= MAX_PHOTOS) throw new ListingError(`You can add up to ${MAX_PHOTOS} photos.`);
    await store.put(key, image.bytes, "image/jpeg");
    try {
      await tx.insert(listingPhotos).values({
        listingId,
        storageKey: key,
        contentType: "image/jpeg",
        bytes: image.bytes.length,
        width: image.width,
        height: image.height,
        position: next,
        sha256: createHash("sha256").update(image.bytes).digest("hex"),
      });
    } catch (error) {
      await store.remove(key).catch(() => {});
      throw error;
    }
  });
}

async function lockOwnedPhoto(tx: Tx, hostId: string, photoId: number) {
  const [row] = await tx
    .select({ photo: listingPhotos })
    .from(listingPhotos)
    .innerJoin(listings, eq(listings.id, listingPhotos.listingId))
    .where(and(eq(listingPhotos.id, photoId), eq(listings.hostId, hostId)));
  if (!row) throw new ListingError("That photo doesn't exist.");
  await lockEditableListing(tx, hostId, row.photo.listingId);
  return row.photo;
}

export async function removeListingPhoto(db: Database, store: PhotoStore, hostId: string, photoId: number) {
  const photo = await db.transaction(async (tx) => {
    const p = await lockOwnedPhoto(tx, hostId, photoId);
    await tx.delete(listingPhotos).where(eq(listingPhotos.id, photoId));
    return p;
  });
  await store.remove(photo.storageKey).catch((error: unknown) => {
    // The record is gone, so nobody can view it; log the leftover file for clean-up.
    console.error(`Photo file not deleted (${photo.storageKey}):`, error instanceof Error ? error.message : "error");
  });
  return photo.listingId;
}

export async function makeCoverPhoto(db: Database, hostId: string, photoId: number) {
  return db.transaction(async (tx) => {
    const p = await lockOwnedPhoto(tx, hostId, photoId);
    const [{ min }] = await tx
      .select({ min: sql<number>`coalesce(min(${listingPhotos.position}), 0)::int` })
      .from(listingPhotos)
      .where(eq(listingPhotos.listingId, p.listingId));
    await tx.update(listingPhotos).set({ position: min - 1 }).where(eq(listingPhotos.id, photoId));
    return p.listingId;
  });
}

/** The photo if this person may see it: the listing's host, or staff and admin. */
export async function photoForViewer(db: Database, photoId: number, viewer: { id: string; roles: Role[] }) {
  const [row] = await db
    .select({ photo: listingPhotos, hostId: listings.hostId })
    .from(listingPhotos)
    .innerJoin(listings, eq(listings.id, listingPhotos.listingId))
    .where(eq(listingPhotos.id, photoId));
  if (!row) return null;
  const staff = viewer.roles.includes("staff") || viewer.roles.includes("admin");
  if (staff || row.hostId === viewer.id) return row.photo;
  // Anyone may see the photos of a room that's live in search (milestone 19).
  return (await isListingLive(db, row.photo.listingId)) ? row.photo : null;
}
