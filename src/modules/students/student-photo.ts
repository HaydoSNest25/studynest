// A student's profile photo (D-032). Same safety steps as host and room photos: real
// JPEG only, location data stripped, private storage, streamed through our own route.
// Who sees it: the student and the team always; a host only once they have a booking
// with the student. Hosts choosing between applicants never see faces, which keeps
// choices fair (and matches NSW's direction on rental applications).
import { randomUUID } from "node:crypto";
import { and, eq, ne } from "drizzle-orm";
import type { Database } from "@/db/client";
import { auditLog, bookings, studentProfiles } from "@/db/schema";
import type { Role } from "@/modules/auth/roles";
import { ImageError, processJpeg } from "@/modules/photos/jpeg";
import { MAX_PHOTO_BYTES } from "@/modules/photos/listing-photos";
import type { PhotoStore } from "@/modules/photos/store";
import { enforce } from "@/modules/security/limits";

export class StudentPhotoError extends Error {}
const MIN_SIDE = 300;

export async function setStudentPhoto(db: Database, store: PhotoStore, studentId: string, upload: Uint8Array) {
  await enforce(db, "upload", studentId, (m) => new StudentPhotoError(m));
  if (upload.length > MAX_PHOTO_BYTES) throw new StudentPhotoError("That photo is too large. Please choose a smaller one.");
  let image;
  try {
    image = processJpeg(upload);
  } catch (error) {
    if (error instanceof ImageError) throw new StudentPhotoError(error.message);
    throw error;
  }
  if (Math.min(image.width, image.height) < MIN_SIDE) throw new StudentPhotoError(`Photos need to be at least ${MIN_SIDE} pixels on each side.`);
  const key = `students/${randomUUID()}.jpg`;
  await store.put(key, image.bytes, "image/jpeg");
  let old: string | null = null;
  try {
    await db.transaction(async (tx) => {
      const [p] = await tx.select({ key: studentProfiles.photoKey }).from(studentProfiles).where(eq(studentProfiles.userId, studentId)).for("update");
      if (!p) throw new StudentPhotoError("Fill in your student profile first.");
      old = p.key;
      await tx.update(studentProfiles).set({ photoKey: key, updatedAt: new Date() }).where(eq(studentProfiles.userId, studentId));
      await tx.insert(auditLog).values({ actorUserId: studentId, action: "student.photo_changed", entityType: "student", entityId: studentId });
    });
  } catch (error) {
    await store.remove(key).catch(() => {});
    throw error;
  }
  if (old) await store.remove(old).catch(() => {});
}

/** The student removes their photo, or staff take down an unsuitable one. The file is deleted. */
export async function removeStudentPhoto(db: Database, store: PhotoStore, studentId: string, actorId = studentId) {
  const old = await db.transaction(async (tx) => {
    const [p] = await tx.select({ key: studentProfiles.photoKey }).from(studentProfiles).where(eq(studentProfiles.userId, studentId)).for("update");
    if (!p?.key) return null;
    await tx.update(studentProfiles).set({ photoKey: null, updatedAt: new Date() }).where(eq(studentProfiles.userId, studentId));
    await tx.insert(auditLog).values({ actorUserId: actorId, action: "student.photo_removed", entityType: "student", entityId: studentId });
    return p.key;
  });
  if (old) await store.remove(old).catch(() => {});
}

export async function hasStudentPhoto(db: Database, studentId: string): Promise<boolean> {
  const [p] = await db.select({ key: studentProfiles.photoKey }).from(studentProfiles).where(eq(studentProfiles.userId, studentId));
  return Boolean(p?.key);
}

/** The storage key, if this viewer may see this student's photo (see the rule at the top). */
export async function studentPhotoForViewer(db: Database, studentId: string, viewer: { id: string; roles: readonly Role[] } | null) {
  if (!viewer) return null;
  const [p] = await db.select({ key: studentProfiles.photoKey }).from(studentProfiles).where(eq(studentProfiles.userId, studentId));
  if (!p?.key) return null;
  if (viewer.id === studentId || viewer.roles.includes("staff") || viewer.roles.includes("admin")) return p.key;
  const [booked] = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(eq(bookings.studentId, studentId), eq(bookings.hostId, viewer.id), ne(bookings.status, "cancelled")))
    .limit(1);
  return booked ? p.key : null;
}
