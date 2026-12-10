"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { HostPhotoError, reviewHostPhoto } from "@/modules/hosts/host-photo";
import { photoStore } from "@/modules/photos/store";
import { BackgroundCheckError, manualCheckSchema, recordManualCheck, withdrawCheck } from "@/modules/background-checks/background-checks";

// Staff actions on a host's police checks and profile photo. Each re-checks the role on the server.

function back(userId: string, outcome: { ok?: string; error?: string }): never {
  const params = new URLSearchParams(outcome.ok ? { ok: outcome.ok } : { error: outcome.error ?? "" });
  redirect(`/admin/hosts/${encodeURIComponent(userId)}?${params}`);
}

export async function recordPoliceCheck(form: FormData) {
  const me = await requireUser({ roles: ["staff", "admin"] });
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

export async function withdrawPoliceCheck(form: FormData) {
  const me = await requireUser({ roles: ["staff", "admin"] });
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
  const me = await requireUser({ roles: ["staff", "admin"] });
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
