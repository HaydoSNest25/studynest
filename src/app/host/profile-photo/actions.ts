"use server";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { HostPhotoError, removeHostPhoto, setHostPhoto } from "@/modules/hosts/host-photo";
import { photoStore } from "@/modules/photos/store";

export type HostPhotoResult = { ok: true } | { ok: false; error: string };

export async function uploadHostPhoto(form: FormData): Promise<HostPhotoResult> {
  const me = await requireUser({ roles: ["host"] });
  const store = photoStore();
  if (!store) return { ok: false, error: "Photo uploads aren't set up yet. Please try again later." };
  const file = form.get("photo");
  if (!(file instanceof File)) return { ok: false, error: "Choose a photo to upload." };
  try {
    await setHostPhoto(getDb(), store, me.id, new Uint8Array(await file.arrayBuffer()));
  } catch (error) {
    if (error instanceof HostPhotoError) return { ok: false, error: error.message };
    throw error;
  }
  return { ok: true };
}

export async function deleteHostPhoto() {
  const me = await requireUser({ roles: ["host"] });
  const store = photoStore();
  if (!store) redirect(`/host?error=${encodeURIComponent("Photo storage isn't set up yet.")}`);
  await removeHostPhoto(getDb(), store, me.id);
  redirect("/host#your-profile");
}
