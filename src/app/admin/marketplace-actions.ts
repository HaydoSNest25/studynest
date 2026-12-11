"use server";
// Admin actions for featured rooms (D-040) and listing reports (D-041).
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { dollarsToCents } from "@/modules/listings/listings";
import { requireUser } from "@/modules/auth/server";
import { FeatureError, setFeaturedWeekPrice } from "@/modules/featured/featured";
import { closeListingReport, ReportError } from "@/modules/listing-reports/listing-reports";

function back(path: string, outcome: { ok?: string; error?: string }): never {
  redirect(`${path}?${new URLSearchParams(outcome.ok ? { ok: outcome.ok } : { error: outcome.error ?? "" })}`);
}

export async function updateFeaturedPrice(form: FormData) {
  const me = await requireUser({ roles: ["admin"] });
  const raw = String(form.get("price") ?? "").trim();
  const cents = raw === "" ? null : dollarsToCents(raw);
  if (cents === null) back("/admin/settings", { error: "Enter the weekly price in dollars, like 9.95, or 0 to switch featuring off." });
  try {
    await setFeaturedWeekPrice(getDb(), { valueCents: cents, reason: String(form.get("reason") ?? ""), by: me.id });
  } catch (e) {
    if (e instanceof FeatureError) back("/admin/settings", { error: e.message });
    throw e;
  }
  revalidatePath("/admin/settings");
  back("/admin/settings", { ok: cents === 0 ? "Featuring switched off." : "Featured price saved." });
}

export async function closeReportAction(form: FormData) {
  const me = await requireUser({ roles: ["staff", "admin"] });
  const status = form.get("status") === "actioned" ? "actioned" : "dismissed";
  try {
    await closeListingReport(getDb(), { id: Number(form.get("id")), by: me.id, status, outcome: String(form.get("outcome") ?? "") });
  } catch (e) {
    if (e instanceof ReportError) back("/admin/listing-reports", { error: e.message });
    throw e;
  }
  back("/admin/listing-reports", { ok: status === "actioned" ? "Report closed as actioned." : "Report dismissed." });
}
