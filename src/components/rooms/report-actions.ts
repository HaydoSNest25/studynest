"use server";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { reportListing, ReportError } from "@/modules/listing-reports/listing-reports";
import { enforce, RateLimitError } from "@/modules/security/limits";

export type ReportState = { ok?: string; error?: string } | null;

export async function reportListingAction(_prev: ReportState, form: FormData): Promise<ReportState> {
  const me = await requireUser();
  const db = getDb();
  try {
    await enforce(db, "problem", me.id);
    const { created } = await reportListing(db, {
      listingId: Number(form.get("listingId")),
      reporterId: me.id,
      reason: String(form.get("reason") ?? ""),
      details: String(form.get("details") ?? ""),
    });
    return { ok: created ? "Thanks. Our team will look at this room. We won't tell the host who reported it." : "You've already reported this room. Our team is looking at it." };
  } catch (e) {
    if (e instanceof ReportError || e instanceof RateLimitError) return { error: e.message };
    throw e;
  }
}
