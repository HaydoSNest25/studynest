"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { eq } from "drizzle-orm";
import { auditLog, hostProfiles } from "@/db/schema";
import { requireStaff } from "@/modules/auth/server";
import { HostPhotoError, reviewHostPhoto } from "@/modules/hosts/host-photo";
import { photoStore } from "@/modules/photos/store";
import { ProofError, proofReviewSchema, reviewProof } from "@/modules/hosts/property-proofs";
import {
  correctEntry,
  correctionSchema,
  LedgerError,
  policeFeeSchema,
  recordPoliceCheckFee,
  refundPoliceCheckFee,
  refundSchema,
} from "@/modules/ledger/ledger";
import { BackgroundCheckError, manualCheckSchema, providerOutcomeSchema, recordManualCheck, recordProviderOutcome, withdrawCheck } from "@/modules/background-checks/background-checks";

// Staff actions on a host's police checks, profile photo and money records. Each re-checks the role on the server.

function back(userId: string, outcome: { ok?: string; error?: string }): never {
  const params = new URLSearchParams(outcome.ok ? { ok: outcome.ok } : { error: outcome.error ?? "" });
  redirect(`/admin/hosts/${encodeURIComponent(userId)}?${params}`);
}

export async function recordPoliceCheck(form: FormData) {
  const me = await requireStaff("hosts");
  const userId = String(form.get("userId") ?? "");
  const parsed = manualCheckSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) back(userId, { error: parsed.error.issues[0]!.message });
  try {
    await recordManualCheck(getDb(), me, userId, parsed.data);
  } catch (error) {
    if (error instanceof BackgroundCheckError) back(userId, { error: error.message });
    throw error;
  }
  back(userId, { ok: "Police check recorded." });
}

export async function recordNccOutcome(form: FormData) {
  const me = await requireStaff("hosts");
  const userId = String(form.get("userId") ?? "");
  const parsed = providerOutcomeSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) back(userId, { error: parsed.error.issues[0]!.message });
  try {
    await recordProviderOutcome(getDb(), me, parsed.data);
  } catch (error) {
    if (error instanceof BackgroundCheckError) back(userId, { error: error.message });
    throw error;
  }
  back(userId, { ok: "Police check outcome recorded." });
}

export async function withdrawPoliceCheck(form: FormData) {
  const me = await requireStaff("hosts");
  const userId = String(form.get("userId") ?? "");
  const checkId = z.coerce.number().int().positive().parse(form.get("checkId"));
  try {
    await withdrawCheck(getDb(), me, checkId);
  } catch (error) {
    if (error instanceof BackgroundCheckError) back(userId, { error: error.message });
    throw error;
  }
  back(userId, { ok: "Police check withdrawn." });
}

export async function decideHostPhoto(form: FormData) {
  const me = await requireStaff("hosts");
  const userId = String(form.get("userId") ?? "");
  const approve = form.get("decision") === "approve";
  try {
    await reviewHostPhoto(getDb(), photoStore(), me, userId, approve);
  } catch (error) {
    if (error instanceof HostPhotoError) back(userId, { error: error.message });
    throw error;
  }
  back(userId, { ok: approve ? "Photo approved." : "Photo removed. The host will see they need a new one." });
}

// ---- Money (ledger) ----

export async function recordPoliceFee(form: FormData) {
  const me = await requireStaff("money");
  const userId = String(form.get("userId") ?? "");
  const parsed = policeFeeSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) back(userId, { error: parsed.error.issues[0]!.message });
  try {
    await recordPoliceCheckFee(getDb(), me, userId, parsed.data);
  } catch (error) {
    if (error instanceof LedgerError) back(userId, { error: error.message });
    throw error;
  }
  back(userId, { ok: "Fee recorded. The host can see the receipt under Payments." });
}

export async function refundPoliceFee(form: FormData) {
  const me = await requireStaff("money");
  const userId = String(form.get("userId") ?? "");
  const entryId = z.coerce.number().int().positive().parse(form.get("entryId"));
  const parsed = refundSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) back(userId, { error: parsed.error.issues[0]!.message });
  try {
    await refundPoliceCheckFee(getDb(), me, entryId, parsed.data);
  } catch (error) {
    if (error instanceof LedgerError) back(userId, { error: error.message });
    throw error;
  }
  back(userId, { ok: "Refund recorded. The host can see the refund receipt under Payments." });
}

export async function correctLedgerEntry(form: FormData) {
  const me = await requireStaff("money");
  const userId = String(form.get("userId") ?? "");
  const entryId = z.coerce.number().int().positive().parse(form.get("entryId"));
  const parsed = correctionSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) back(userId, { error: parsed.error.issues[0]!.message });
  try {
    await correctEntry(getDb(), me, entryId, parsed.data);
  } catch (error) {
    if (error instanceof LedgerError) back(userId, { error: error.message });
    throw error;
  }
  back(userId, { ok: "Entry cancelled with a correction. Both stay on the record." });
}

// ---- Right-to-host documents (D-016): recording the outcome deletes the file ----

export async function decideProof(form: FormData) {
  const me = await requireStaff("hosts");
  const userId = String(form.get("userId") ?? "");
  const parsed = proofReviewSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) back(userId, { error: parsed.error.issues[0]!.message });
  try {
    await reviewProof(getDb(), photoStore(), me, parsed.data);
  } catch (error) {
    if (error instanceof ProofError) back(userId, { error: error.message });
    throw error;
  }
  back(userId, { ok: parsed.data.decision === "accept" ? "Document accepted and the file deleted." : "Marked not accepted and the file deleted. The host will see your note." });
}

/** A room limit for one host (organisations, once their registration is checked). Blank: platform limit. */
export async function setRoomLimit(form: FormData) {
  const me = await requireStaff("hosts");
  const userId = String(form.get("userId") ?? "");
  const raw = String(form.get("roomLimit") ?? "").trim();
  const parsed = z.union([z.literal("").transform(() => null), z.coerce.number().int().min(1).max(2000)]).safeParse(raw);
  if (!parsed.success) back(userId, { error: "Enter a whole number from 1 to 2000, or leave it blank." });
  const reason = String(form.get("reason") ?? "").trim().slice(0, 300);
  if (parsed.data !== null && reason.length < 5) back(userId, { error: "Say why, for example the boarding house registration number you checked." });
  const db = getDb();
  await db.transaction(async (tx) => {
    await tx.update(hostProfiles).set({ roomLimit: parsed.data, updatedAt: new Date() }).where(eq(hostProfiles.userId, userId));
    await tx.insert(auditLog).values({ actorUserId: me.id, action: "host.room_limit_set", entityType: "user", entityId: userId, details: { roomLimit: parsed.data, reason } });
  });
  back(userId, { ok: parsed.data === null ? "Room limit back to the platform setting." : `Room limit set to ${parsed.data}.` });
}
