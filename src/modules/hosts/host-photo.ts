// A host's profile photo: the face students will see. Same safety steps as listing
// photos (real JPEG only, location data stripped, private storage), and staff check
// each new photo before it's shown to anyone but the host and the team.
import { enforce } from "@/modules/security/limits";
import { hostHasLiveListing } from "@/modules/search/search";
import { randomUUID } from "node:crypto";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import type { Database } from "@/db/client";
import { auditLog, hostProfiles } from "@/db/schema";
import type { Role } from "@/modules/auth/roles";
import { ImageError, processJpeg } from "@/modules/photos/jpeg";
import type { PhotoStore } from "@/modules/photos/store";
import { MAX_PHOTO_BYTES } from "@/modules/photos/listing-photos";

export class HostPhotoError extends Error {}
const MIN_SIDE = 300;

export type HostPhotoState = "none" | "pending" | "approved";
export const hostPhotoState = (h: { photoKey: string | null; photoApprovedAt: Date | null } | null): HostPhotoState =>
  !h?.photoKey ? "none" : h.photoApprovedAt ? "approved" : "pending";

const staffRole = (roles: readonly Role[]) => roles.includes("staff") || roles.includes("admin");

export async function setHostPhoto(db: Database, store: PhotoStore, hostId: string, upload: Uint8Array) {
  await enforce(db, "upload", hostId, (m) => new HostPhotoError(m));
  if (upload.length > MAX_PHOTO_BYTES) throw new HostPhotoError("That photo is too large. Please choose a smaller one.");
  let image;
  try {
    image = processJpeg(upload);
  } catch (error) {
    if (error instanceof ImageError) throw new HostPhotoError(error.message);
    throw error;
  }
  if (Math.min(image.width, image.height) < MIN_SIDE) throw new HostPhotoError(`Photos need to be at least ${MIN_SIDE} pixels on each side.`);
  const key = `hosts/${randomUUID()}.jpg`;
  await store.put(key, image.bytes, "image/jpeg");
  let old: string | null = null;
  try {
    await db.transaction(async (tx) => {
      const [h] = await tx.select({ key: hostProfiles.photoKey, status: hostProfiles.status }).from(hostProfiles).where(eq(hostProfiles.userId, hostId)).for("update");
      if (!h) throw new HostPhotoError("Fill in 'About you' first.");
      if (h.status === "declined") throw new HostPhotoError("This hosting account can't be changed.");
      old = h.key;
      await tx.update(hostProfiles).set({ photoKey: key, photoApprovedAt: null, photoApprovedBy: null, updatedAt: new Date() }).where(eq(hostProfiles.userId, hostId));
      await tx.insert(auditLog).values({ actorUserId: hostId, action: "host.photo_changed", entityType: "host", entityId: hostId });
    });
  } catch (error) {
    await store.remove(key).catch(() => {});
    throw error;
  }
  if (old) await store.remove(old).catch(() => {});
}

export async function removeHostPhoto(db: Database, store: PhotoStore, hostId: string) {
  const old = await db.transaction(async (tx) => {
    const [h] = await tx.select({ key: hostProfiles.photoKey }).from(hostProfiles).where(eq(hostProfiles.userId, hostId)).for("update");
    if (!h?.key) return null;
    await tx.update(hostProfiles).set({ photoKey: null, photoApprovedAt: null, photoApprovedBy: null, updatedAt: new Date() }).where(eq(hostProfiles.userId, hostId));
    await tx.insert(auditLog).values({ actorUserId: hostId, action: "host.photo_removed", entityType: "host", entityId: hostId });
    return h.key;
  });
  if (old) await store.remove(old).catch(() => {});
}

/** Staff approve the current photo, or reject it (the file is deleted and the host asked for another). */
export async function reviewHostPhoto(
  db: Database,
  store: PhotoStore | null,
  staff: { id: string; roles: readonly Role[] },
  hostId: string,
  approve: boolean,
  now = new Date(),
) {
  if (!staffRole(staff.roles)) throw new HostPhotoError("Only the team can do that.");
  if (staff.id === hostId) throw new HostPhotoError("Someone else must check your own photo.");
  const old = await db.transaction(async (tx) => {
    const [h] = await tx
      .select({ key: hostProfiles.photoKey, approvedAt: hostProfiles.photoApprovedAt })
      .from(hostProfiles)
      .where(eq(hostProfiles.userId, hostId))
      .for("update");
    if (!h?.key) throw new HostPhotoError("This host has no photo to check.");
    if (approve && h.approvedAt) throw new HostPhotoError("That photo is already approved.");
    await tx
      .update(hostProfiles)
      .set(approve ? { photoApprovedAt: now, photoApprovedBy: staff.id, updatedAt: now } : { photoKey: null, photoApprovedAt: null, photoApprovedBy: null, updatedAt: now })
      .where(eq(hostProfiles.userId, hostId));
    await tx.insert(auditLog).values({ actorUserId: staff.id, action: approve ? "host.photo_approved" : "host.photo_rejected", entityType: "host", entityId: hostId });
    return approve ? null : h.key;
  });
  if (old && store) await store.remove(old).catch(() => {});
}

/**
 * The storage key, if this viewer may see this host's photo: the host and staff
 * always; anyone else only once staff approved it and the host has a live room.
 */
export async function hostPhotoForViewer(db: Database, hostId: string, viewer: { id: string; roles: readonly Role[] } | null) {
  const [h] = await db.select({ key: hostProfiles.photoKey, approved: hostProfiles.photoApprovedAt }).from(hostProfiles).where(eq(hostProfiles.userId, hostId));
  if (!h?.key) return null;
  if (viewer && (viewer.id === hostId || staffRole(viewer.roles))) return h.key;
  return h.approved && (await hostHasLiveListing(db, hostId)) ? h.key : null;
}

/** Hosts whose new photo is waiting for the team. */
export async function photosToCheck(db: Database) {
  return db
    .select({ userId: hostProfiles.userId })
    .from(hostProfiles)
    .where(and(isNotNull(hostProfiles.photoKey), isNull(hostProfiles.photoApprovedAt)));
}
