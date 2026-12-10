"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { geocoder } from "@/modules/maps/server";
import { addCampus, campusSchema, locateCampus, setCampusActive, StudentError } from "@/modules/students/profile";

function back(outcome: { ok?: string; error?: string }): never {
  redirect(`/admin/campuses?${new URLSearchParams(outcome.ok ? { ok: outcome.ok } : { error: outcome.error ?? "" })}`);
}

export async function createCampus(form: FormData) {
  const me = await requireUser({ roles: ["staff", "admin"] });
  const parsed = campusSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) back({ error: parsed.error.issues[0]!.message });
  try {
    const result = await addCampus(getDb(), me.id, parsed.data, geocoder());
    back({ ok: result.located ? "Campus added and placed on the map." : "Campus added. It isn't on the map yet, so distances won't show for it." });
  } catch (error) {
    if (error instanceof StudentError) back({ error: error.message });
    throw error;
  }
}

export async function toggleCampus(form: FormData) {
  const me = await requireUser({ roles: ["staff", "admin"] });
  const id = z.coerce.number().int().positive().parse(form.get("id"));
  const active = form.get("active") === "true";
  try {
    await setCampusActive(getDb(), me.id, id, active);
  } catch (error) {
    if (error instanceof StudentError) back({ error: error.message });
    throw error;
  }
  back({ ok: active ? "Campus shown to students." : "Campus hidden from students." });
}

export async function relocateCampus(form: FormData) {
  const me = await requireUser({ roles: ["staff", "admin"] });
  const id = z.coerce.number().int().positive().parse(form.get("id"));
  const geocode = geocoder();
  if (!geocode) back({ error: "Maps aren't switched on for this site." });
  try {
    await locateCampus(getDb(), me.id, id, geocode);
  } catch (error) {
    if (error instanceof StudentError) back({ error: error.message });
    throw error;
  }
  back({ ok: "Campus placed on the map." });
}
