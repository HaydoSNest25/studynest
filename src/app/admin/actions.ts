"use server";
import { affordabilityRuleSchema, changeAffordabilityRule } from "@/modules/affordability/affordability";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { userStatus } from "@/db/schema";
import {
  AdminError,
  changeRole,
  claimOwnership,
  scheduleSettingChange,
  setEnquiryStatus,
  setUserStatus,
  settingChangeSchema,
} from "@/modules/admin/admin";
import { requireUser, requireStaff } from "@/modules/auth/server";
import { JOB_PRESETS, setPermissions } from "@/modules/security/permissions";
import { changeGstRegistration, gstRegistrationSchema, LedgerError } from "@/modules/ledger/ledger";
import { siteConfig } from "@/lib/site";
import { emailSender } from "@/modules/email/server";
import { hostDecisionEmail } from "@/modules/email/templates";
import { changePolicySetting, policySettingSchema, RefundError } from "@/modules/bookings/refunds";
import { changeRoomLimit, ListingError, listingReviewSchema, reviewListing, roomLimitSchema } from "@/modules/listings/listings";
import { listingDecisionEmail } from "@/modules/email/templates";
import { autoApprovalSettingsSchema, changeAutoApproval, finishSpotCheck, spotCheckRequestChanges } from "@/modules/listings/auto-approve";
import { IdentityError, refreshIdentityCheck } from "@/modules/identity/identity";
import { identityClient } from "@/modules/identity/server";
import { PayoutError, refreshPayoutStatus } from "@/modules/payouts/payouts";
import { payoutsClient } from "@/modules/payouts/server";
import { StripeError } from "@/modules/payouts/stripe";
import { HostError, identityCheckSchema, recordIdentityCheck, reviewHost, reviewSchema } from "@/modules/hosts/onboarding";

// Every action re-checks the signed-in person's role on the server. Hiding a
// button is never the only protection.

function back(path: string, outcome: { ok?: string; error?: string }): never {
  const params = new URLSearchParams(outcome.ok ? { ok: outcome.ok } : { error: outcome.error ?? "" });
  redirect(`${path}?${params}`);
}

async function run(path: string, okMessage: string, fn: () => Promise<unknown>): Promise<never> {
  try {
    await fn();
  } catch (error) {
    if (error instanceof AdminError || error instanceof HostError || error instanceof ListingError || error instanceof PayoutError || error instanceof IdentityError) {
      back(path, { error: error.message });
    }
    if (error instanceof StripeError) {
      console.error("Stripe request failed:", error.message);
      back(path, { error: "Stripe couldn't be reached. Try again in a few minutes." });
    }
    throw error;
  }
  back(path, { ok: okMessage });
}

const enquiryForm = z.object({ id: z.coerce.number().int().positive(), status: z.enum(["new", "in_progress", "closed"]) });

export async function updateEnquiryStatus(form: FormData) {
  const me = await requireStaff("enquiries");
  const input = enquiryForm.parse(Object.fromEntries(form));
  await run(`/admin/enquiries/${input.id}`, "Status updated.", () =>
    setEnquiryStatus(getDb(), { ...input, actorId: me.id }),
  );
}

const statusForm = z.object({ userId: z.string().min(1), status: z.enum(userStatus.enumValues) });

export async function updateUserStatus(form: FormData) {
  const me = await requireUser({ roles: ["admin"] });
  const input = statusForm.parse(Object.fromEntries(form));
  await run("/admin/users", "Account status updated.", () => setUserStatus(getDb(), { ...input, actorId: me.id }));
}

const roleForm = z.object({
  userId: z.string().min(1),
  role: z.enum(["student", "host", "staff", "admin", "owner"]),
  action: z.enum(["grant", "revoke"]),
});

export async function updateRole(form: FormData) {
  const me = await requireUser({ roles: ["admin"] });
  const input = roleForm.parse(Object.fromEntries(form));
  await run("/admin/users", "Roles updated.", () => changeRole(getDb(), { ...input, actorId: me.id }));
}

/** Which jobs a staff member can do (D-047). Admin only. */
export async function updateStaffPermissions(form: FormData) {
  const me = await requireUser({ roles: ["admin"] });
  const userId = z.string().min(1).parse(form.get("userId"));
  const wanted = form.getAll("permission").map(String);
  await run("/admin/users", "Staff jobs updated.", () => setPermissions(getDb(), me, userId, wanted));
}

/** Sets a staff member's jobs to a ready-made level such as IT support (D-057). */
export async function applyJobPreset(form: FormData) {
  const me = await requireUser({ roles: ["admin"] });
  const userId = z.string().min(1).parse(form.get("userId"));
  const preset = JOB_PRESETS[z.string().parse(form.get("preset"))];
  if (!preset) back("/admin/users", { error: "Unknown level." });
  await run("/admin/users", `Jobs set to ${preset.label}.`, () => setPermissions(getDb(), me, userId, preset.jobs));
}

/** First-time setup: the first admin to press it becomes the owner (D-057). */
export async function claimOwnershipAction() {
  const me = await requireUser({ roles: ["admin"] });
  await run("/admin/users", "You're now the owner.", () => claimOwnership(getDb(), me.id));
}

export async function scheduleSetting(form: FormData) {
  const me = await requireUser({ roles: ["admin"] });
  const parsed = settingChangeSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) back("/admin/settings", { error: parsed.error.issues[0]!.message });
  // The date picker gives a calendar day; the change starts at midnight Sydney time.
  const day = String(form.get("effectiveFrom"));
  const effectiveFrom = new Date(`${day}T00:00:00${sydneyOffset(day)}`);
  await run("/admin/settings", "Change scheduled.", () =>
    scheduleSettingChange(getDb(), {
      key: parsed.data.key,
      valueBps: parsed.data.percent,
      effectiveFrom,
      reason: parsed.data.reason,
      actorId: me.id,
    }),
  );
}

// ---- Hosts ----

export async function recordHostIdentityCheck(form: FormData) {
  const me = await requireStaff("hosts");
  const userId = String(form.get("userId") ?? "");
  const path = `/admin/hosts/${encodeURIComponent(userId)}`;
  const parsed = identityCheckSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) back(path, { error: parsed.error.issues[0]!.message });
  await run(path, "ID check recorded.", () => recordIdentityCheck(getDb(), { ...parsed.data, userId, actorId: me.id }));
}

export async function reviewHostApplication(form: FormData) {
  const me = await requireStaff("hosts");
  const userId = String(form.get("userId") ?? "");
  const path = `/admin/hosts/${encodeURIComponent(userId)}`;
  const parsed = reviewSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) back(path, { error: parsed.error.issues[0]!.message });
  let emailed = false;
  await run(path, "Decision saved.", async () => {
    const result = await reviewHost(getDb(), { ...parsed.data, userId, actorId: me.id });
    // The decision is saved either way; if the email fails, staff are told to follow up.
    const send = emailSender("Host decision email not sent");
    if (send) {
      const hostUrl = new URL("/host", siteConfig().url).toString();
      emailed = await send(hostDecisionEmail(result.email, result.name, result.status, result.note, hostUrl)).then(
        () => true,
        (error: unknown) => {
          console.error("Host decision email not sent:", error instanceof Error ? error.message : "send failed");
          return false;
        },
      );
    }
    if (!emailed) throw new AdminError("Decision saved, but the email to the host failed. Please contact them directly.");
  });
}

// ---- Listings ----

export async function reviewListingApplication(form: FormData) {
  const me = await requireStaff("listings");
  const id = z.coerce.number().int().positive().parse(form.get("id"));
  const path = `/admin/listings/${id}`;
  const parsed = listingReviewSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) back(path, { error: parsed.error.issues[0]!.message });
  await run(path, "Decision saved.", async () => {
    const result = await reviewListing(getDb(), { ...parsed.data, id, actorId: me.id });
    const send = emailSender("Listing decision email not sent");
    const url = new URL(`/host/listings/${id}`, siteConfig().url).toString();
    const emailed = send
      ? await send(listingDecisionEmail(result.email, result.name, result.title, result.status, result.note, url)).then(
          () => true,
          (error: unknown) => {
            console.error("Listing decision email not sent:", error instanceof Error ? error.message : "send failed");
            return false;
          },
        )
      : false;
    if (!emailed) throw new AdminError("Decision saved, but the email to the host failed. Please contact them directly.");
  });
}

export async function updateGstRegistration(form: FormData) {
  const me = await requireUser({ roles: ["admin"] });
  const parsed = gstRegistrationSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) back("/admin/settings", { error: parsed.error.issues[0]!.message });
  try {
    await changeGstRegistration(getDb(), me, parsed.data);
  } catch (error) {
    if (error instanceof LedgerError) back("/admin/settings", { error: error.message });
    throw error;
  }
  back("/admin/settings", { ok: "GST registration saved. Receipts dated from then will show GST." });
}

export async function updatePolicySetting(form: FormData) {
  const me = await requireUser({ roles: ["admin"] });
  const parsed = policySettingSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) back("/admin/settings", { error: parsed.error.issues[0]!.message });
  try {
    await changePolicySetting(getDb(), { ...parsed.data!, actorId: me.id });
  } catch (error) {
    if (error instanceof RefundError) back("/admin/settings", { error: error.message });
    throw error;
  }
  back("/admin/settings", { ok: "Cancellation policy setting changed." });
}

export async function updateRoomLimit(form: FormData) {
  const me = await requireUser({ roles: ["admin"] });
  const parsed = roomLimitSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) back("/admin/settings", { error: parsed.error.issues[0]!.message });
  await run("/admin/settings", "Limit changed.", () => changeRoomLimit(getDb(), { ...parsed.data, actorId: me.id }));
}

export async function updateAffordabilityRule(form: FormData) {
  const me = await requireUser({ roles: ["admin"] });
  const parsed = affordabilityRuleSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) back("/admin/settings", { error: parsed.error.issues[0]!.message });
  await run("/admin/settings", "Affordability rule changed.", () => changeAffordabilityRule(getDb(), { ...parsed.data, actorId: me.id }));
}

// "+10:00" or "+11:00" depending on daylight saving on that day.
function sydneyOffset(day: string): string {
  const probe = new Date(`${day}T12:00:00Z`);
  const name = new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", timeZoneName: "longOffset" })
    .formatToParts(probe)
    .find((p) => p.type === "timeZoneName")!.value; // e.g. "GMT+11:00"
  return name.replace("GMT", "") || "+10:00";
}

export async function checkHostPayouts(form: FormData) {
  const me = await requireStaff("hosts");
  const userId = String(form.get("userId") ?? "");
  const path = `/admin/hosts/${encodeURIComponent(userId)}`;
  const stripe = payoutsClient();
  if (!stripe) back(path, { error: "Stripe isn't configured for this site." });
  await run(path, "Payout status checked with Stripe.", () => refreshPayoutStatus(getDb(), stripe, userId, me.id));
}

export async function checkHostIdentity(form: FormData) {
  const me = await requireStaff("hosts");
  const userId = String(form.get("userId") ?? "");
  const path = `/admin/hosts/${encodeURIComponent(userId)}`;
  const stripe = identityClient();
  if (!stripe) back(path, { error: "Stripe isn't configured for this site." });
  await run(path, "ID check status updated from Stripe.", () => refreshIdentityCheck(getDb(), stripe, userId, me.id));
}

// ---- Spot checks on rooms approved automatically (D-028) ----

const spotSchema = z.object({ id: z.coerce.number().int().positive(), note: z.string().trim().max(2000).optional() });

export async function finishSpotCheckAction(form: FormData) {
  const me = await requireStaff("listings");
  const p = spotSchema.parse(Object.fromEntries(form));
  await finishSpotCheck(getDb(), p.id, me.id);
  back(`/admin/listings/${p.id}`, { ok: "Spot check done." });
}

export async function spotCheckChangesAction(form: FormData) {
  const me = await requireStaff("listings");
  const p = spotSchema.parse(Object.fromEntries(form));
  const path = `/admin/listings/${p.id}`;
  if (!p.note || p.note.length < 5) back(path, { error: "Tell the host what to change." });
  const result = await spotCheckRequestChanges(getDb(), p.id, me.id, p.note!);
  if (!result) back(path, { error: "This room is no longer live, so nothing changed." });
  const send = emailSender("Listing decision email not sent");
  const url = new URL(`/host/listings/${p.id}`, siteConfig().url).toString();
  if (send) {
    await send(listingDecisionEmail(result!.email, result!.name, result!.title, "changes_requested", p.note!, url)).catch(() => console.error("Listing decision email not sent"));
  }
  back(path, { ok: "The room is off search and the host has been asked for changes." });
}

export async function updateAutoApproval(form: FormData) {
  const me = await requireUser({ roles: ["admin"] });
  const parsed = autoApprovalSettingsSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) back("/admin/settings", { error: parsed.error.issues[0]!.message });
  await changeAutoApproval(getDb(), { ...parsed.data!, actorId: me.id });
  back("/admin/settings", { ok: "Auto-approval updated." });
}
