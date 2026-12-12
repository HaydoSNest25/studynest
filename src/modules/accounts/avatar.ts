// Profile photos for the account menu and chat (D-078). Each person's photo keeps its own
// rule: a student's is seen by them, the team and a host once they have a booking; a
// host's by them and the team; a team member's by anyone signed in who chats with them.
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Database } from "@/db/client";
import { auditLog, hostProfiles, staffPhotos, studentProfiles } from "@/db/schema";
import type { Role } from "@/modules/auth/roles";
import { ImageError, processJpeg } from "@/modules/photos/jpeg";
import { MAX_PHOTO_BYTES } from "@/modules/photos/listing-photos";
import type { PhotoStore } from "@/modules/photos/store";
import { enforce } from "@/modules/security/limits";

export class StaffPhotoError extends Error {}
const isStaff = (roles: readonly Role[]) => roles.includes("staff") || roles.includes("admin");

/** The photo URL to show in this person's own account menu, or null for initials. */
export async function ownAvatarUrl(db: Database, user: { id: string; roles: readonly Role[] }): Promise<string | null> {
  const id = encodeURIComponent(user.id);
  if (isStaff(user.roles)) {
    const [s] = await db.select({ key: staffPhotos.photoKey }).from(staffPhotos).where(eq(staffPhotos.userId, user.id));
    if (s) return `/api/staff-photos/${id}?v=${encodeURIComponent(s.key.slice(-12))}`;
  }
  if (user.roles.includes("host")) {
    const [h] = await db.select({ key: hostProfiles.photoKey }).from(hostProfiles).where(eq(hostProfiles.userId, user.id));
    if (h?.key) return `/api/host-photos/${id}?v=${encodeURIComponent(h.key.slice(-12))}`;
  }
  if (user.roles.includes("student")) {
    const [st] = await db.select({ key: studentProfiles.photoKey }).from(studentProfiles).where(eq(studentProfiles.userId, user.id));
    if (st?.key) return `/api/student-photos/${id}?v=${encodeURIComponent(st.key.slice(-12))}`;
  }
  return null;
}

export async function staffPhotoKey(db: Pick<Database, "select">, userId: string) {
  const [s] = await db.select({ key: staffPhotos.photoKey }).from(staffPhotos).where(eq(staffPhotos.userId, userId));
  return s?.key ?? null;
}

export async function setStaffPhoto(db: Database, store: PhotoStore, user: { id: string; roles: readonly Role[] }, upload: Uint8Array) {
  if (!isStaff(user.roles)) throw new StaffPhotoError("Only the StudyNest team can add a team photo.");
  await enforce(db, "upload", user.id, (m) => new StaffPhotoError(m));
  if (upload.length > MAX_PHOTO_BYTES) throw new StaffPhotoError("That photo is too large. Please choose a smaller one.");
  let image;
  try {
    image = processJpeg(upload);
  } catch (error) {
    if (error instanceof ImageError) throw new StaffPhotoError(error.message);
    throw error;
  }
  if (Math.min(image.width, image.height) < 200) throw new StaffPhotoError("Photos need to be at least 200 pixels on each side.");
  const key = `staff/${randomUUID()}.jpg`;
  await store.put(key, image.bytes, "image/jpeg");
  const old = await db.transaction(async (tx) => {
    const prev = await staffPhotoKey(tx, user.id);
    await tx.insert(staffPhotos).values({ userId: user.id, photoKey: key }).onConflictDoUpdate({ target: staffPhotos.userId, set: { photoKey: key, updatedAt: new Date() } });
    await tx.insert(auditLog).values({ actorUserId: user.id, action: "staff.photo_changed", entityType: "user", entityId: user.id });
    return prev;
  });
  if (old) await store.remove(old).catch(() => {});
}

export async function removeStaffPhoto(db: Database, store: PhotoStore, userId: string) {
  const old = await db.transaction(async (tx) => {
    const prev = await staffPhotoKey(tx, userId);
    if (prev) {
      await tx.delete(staffPhotos).where(eq(staffPhotos.userId, userId));
      await tx.insert(auditLog).values({ actorUserId: userId, action: "staff.photo_removed", entityType: "user", entityId: userId });
    }
    return prev;
  });
  if (old) await store.remove(old).catch(() => {});
}
