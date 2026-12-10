"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { siteConfig } from "@/lib/site";
import { requireUser } from "@/modules/auth/server";
import { teamNotifier } from "@/modules/email/server";
import { listingSubmittedEmail } from "@/modules/email/templates";
import {
  archiveListing,
  createListing,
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

export type ListingFormState = { error: string; fieldErrors?: FieldErrors; values: Record<string, string>; attempt: number } | null;

export async function saveListingForm(id: number, previous: ListingFormState, form: FormData): Promise<ListingFormState> {
  const me = await requireUser({ roles: ["host"] });
  const raw = Object.fromEntries([...form.entries()].filter(([k]) => !k.startsWith("$")).map(([k, v]) => [k, String(v)]));
  const result = await saveListing(getDb(), me.id, id, raw);
  if (!result.ok) return { error: result.error, fieldErrors: result.fieldErrors, values: raw, attempt: (previous?.attempt ?? 0) + 1 };
  redirect(`/host/listings/${id}?saved=${result.reopened ? "reopened" : "1"}`);
}

export async function sendListing(form: FormData) {
  const me = await requireUser({ roles: ["host"] });
  const id = idOf(form);
  const db = getDb();
  await attempt(`/host/listings/${id}`, () => submitListing(db, me.id, id));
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
