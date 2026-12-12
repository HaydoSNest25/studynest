"use server";
import { billingStripeClient } from "@/modules/bookings/server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { siteConfig } from "@/lib/site";
import { requireUser } from "@/modules/auth/server";
import { emailSender, teamNotifier } from "@/modules/email/server";
import { listingDecisionEmail, listingSubmittedEmail } from "@/modules/email/templates";
import { addListingPhoto, makeCoverPhoto, removeListingPhoto } from "@/modules/photos/listing-photos";
import { photoStore } from "@/modules/photos/store";
import { updateListingLocation } from "@/modules/maps/maps";
import { tryAutoApprove } from "@/modules/listings/auto-approve";
import { geocoder } from "@/modules/maps/server";
import {
  archiveListing,
  confirmListing,
  createListing,
  duplicateListing,
  getHostListing,
  ListingError,
  saveListing,
  setListingPaused,
  submitListing,
  type FieldErrors,
} from "@/modules/listings/listings";

// Every action re-checks the host role, and the module checks the host owns the listing.

const idOf = (form: FormData) => z.coerce.number().int().positive().parse(form.get("id"));

async function attempt(path: string, fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (error) {
    if (error instanceof ListingError) redirect(`${path}?error=${encodeURIComponent(error.message)}`);
    throw error;
  }
}

export async function addListing() {
  const me = await requireUser({ roles: ["host"] });
  let id = 0;
  await attempt("/host", async () => {
    id = await createListing(getDb(), me.id);
  });
  redirect(`/host/listings/${id}`);
}

export type ListingFormState = { error: string; fieldErrors?: FieldErrors; values: Record<string, string | string[]>; attempt: number } | null;

export async function saveListingForm(id: number, previous: ListingFormState, form: FormData): Promise<ListingFormState> {
  const me = await requireUser({ roles: ["host"] });
  const raw: Record<string, string | string[]> = { accessFeatures: [] };
  for (const [k, v] of form.entries()) {
    if (k.startsWith("$")) continue;
    // Checkbox groups send the same name more than once.
    if (k === "accessFeatures") raw[k] = [...(raw[k] as string[]), String(v)];
    else raw[k] = String(v);
  }
  const result = await saveListing(getDb(), me.id, id, raw);
  if (!result.ok) return { error: result.error, fieldErrors: result.fieldErrors, values: raw, attempt: (previous?.attempt ?? 0) + 1 };
  // Look the address up on the map when it changed (once per change, server-side only).
  const geocode = geocoder();
  if (geocode) await updateListingLocation(getDb(), me.id, id, geocode);
  redirect(`/host/listings/${id}?saved=${result.reopened ? "reopened" : result.liveUpdate ? "live" : "1"}`);
}

export async function sendListing(form: FormData) {
  const me = await requireUser({ roles: ["host"] });
  const id = idOf(form);
  const db = getDb();
  await attempt(`/host/listings/${id}`, () => submitListing(db, me.id, id, new Date(), { requireBillingMethod: billingStripeClient() !== null }));
  // Rooms that pass every check go live straight away (D-028); the rest wait for our team.
  const auto = await tryAutoApprove(db, id).catch((error: unknown) => {
    console.error("Auto-approval skipped:", error instanceof Error ? error.message : "failed");
    return { approved: false as const };
  });
  if (auto.approved) {
    const send = emailSender("Listing decision email not sent");
    const url = new URL(`/host/listings/${id}`, siteConfig().url).toString();
    if (send) {
      await send(listingDecisionEmail(auto.email, auto.name, auto.title, "approved", null, url)).catch((error: unknown) => {
        console.error("Listing decision email not sent:", error instanceof Error ? error.message : "send failed");
      });
    }
    redirect(`/host/listings/${id}?sent=live`);
  }
  const team = teamNotifier("New-listing email not sent");
  const listing = await getHostListing(db, me.id, id);
  if (team && listing) {
    const url = new URL(`/admin/listings/${id}`, siteConfig().url).toString();
    await team.send(listingSubmittedEmail(team.to, me.name, listing.title ?? "Untitled", listing.town ?? "unknown town", url)).catch((error: unknown) => {
      console.error("New-listing email not sent:", error instanceof Error ? error.message : "send failed");
    });
  }
  redirect(`/host/listings/${id}?sent=1`);
}

export async function copyListing(form: FormData) {
  const me = await requireUser({ roles: ["host"] });
  const id = idOf(form);
  let copy = 0;
  await attempt(`/host/listings/${id}`, async () => {
    copy = await duplicateListing(getDb(), me.id, id);
  });
  redirect(`/host/listings/${copy}?copied=1`);
}

export async function confirmListingDetails(form: FormData) {
  const me = await requireUser({ roles: ["host"] });
  const id = idOf(form);
  await attempt(`/host/listings/${id}`, () => confirmListing(getDb(), me.id, id));
  redirect(`/host/listings/${id}?confirmed=1`);
}

export async function pauseListing(form: FormData) {
  const me = await requireUser({ roles: ["host"] });
  const id = idOf(form);
  const paused = form.get("paused") === "true";
  await attempt(`/host/listings/${id}`, () => setListingPaused(getDb(), me.id, id, paused));
  redirect(`/host/listings/${id}`);
}

export async function removeListing(form: FormData) {
  const me = await requireUser({ roles: ["host"] });
  const id = idOf(form);
  await attempt(`/host/listings/${id}`, () => archiveListing(getDb(), me.id, id));
  redirect("/host?removed=1");
}

// ---- Photos ----

export type PhotoUploadResult = { ok: true } | { ok: false; error: string };

// Called once per photo by the upload form, after the browser has shrunk it and
// converted it to JPEG. Returns a result instead of redirecting, so several photos
// can upload one after another.
export async function uploadListingPhoto(id: number, form: FormData): Promise<PhotoUploadResult> {
  const me = await requireUser({ roles: ["host"] });
  const store = photoStore();
  if (!store) return { ok: false, error: "Photo uploads aren't set up yet. Please try again later." };
  const file = form.get("photo");
  if (!(file instanceof File)) return { ok: false, error: "Choose a photo to upload." };
  try {
    await addListingPhoto(getDb(), store, me.id, id, new Uint8Array(await file.arrayBuffer()));
  } catch (error) {
    if (error instanceof ListingError) return { ok: false, error: error.message };
    throw error;
  }
  return { ok: true };
}

export async function deleteListingPhoto(form: FormData) {
  const me = await requireUser({ roles: ["host"] });
  const photoId = z.coerce.number().int().positive().parse(form.get("photoId"));
  const listingId = idOf(form);
  const store = photoStore();
  if (!store) redirect(`/host/listings/${listingId}?error=${encodeURIComponent("Photo storage isn't set up yet.")}`);
  await attempt(`/host/listings/${listingId}`, () => removeListingPhoto(getDb(), store, me.id, photoId));
  redirect(`/host/listings/${listingId}#photos`);
}

export async function coverListingPhoto(form: FormData) {
  const me = await requireUser({ roles: ["host"] });
  const photoId = z.coerce.number().int().positive().parse(form.get("photoId"));
  const listingId = idOf(form);
  await attempt(`/host/listings/${listingId}`, () => makeCoverPhoto(getDb(), me.id, photoId));
  redirect(`/host/listings/${listingId}#photos`);
}
