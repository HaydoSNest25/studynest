"use server";
// A team member's photo for chat (D-078).
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { removeStaffPhoto, setStaffPhoto, StaffPhotoError } from "@/modules/accounts/avatar";
import { photoStore } from "@/modules/photos/store";
import type { PhotoUploadResult } from "@/components/photos/profile-photo-uploader";

export async function uploadStaffPhoto(form: FormData): Promise<PhotoUploadResult> {
  const me = await requireUser();
  const store = photoStore();
  if (!store) return { ok: false, error: "Photo uploads aren't set up yet. Please try again later." };
  const file = form.get("photo");
  if (!(file instanceof File)) return { ok: false, error: "Choose a photo to upload." };
  try {
    await setStaffPhoto(getDb(), store, me, new Uint8Array(await file.arrayBuffer()));
  } catch (error) {
    if (error instanceof StaffPhotoError) return { ok: false, error: error.message };
    throw error;
  }
  return { ok: true };
}

export async function deleteStaffPhoto() {
  const me = await requireUser();
  const store = photoStore();
  if (store) await removeStaffPhoto(getDb(), store, me.id);
  redirect("/account#team-photo");
}
