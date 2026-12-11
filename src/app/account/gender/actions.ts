"use server";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import { getDb } from "@/db";
import { HouseholdError, saveGender, saveHousehold } from "@/modules/accounts/gender";
import { requireUser } from "@/modules/auth/server";

const back = (params: Record<string, string>): never => redirect(`/account/gender?${new URLSearchParams(params)}`);

export async function saveGenderAction(form: FormData) {
  const me = await requireUser();
  let reset = false;
  try {
    ({ householdReset: reset } = await saveGender(getDb(), me.id, {
      gender: String(form.get("gender") ?? ""),
      genderDescribed: String(form.get("genderDescribed") ?? ""),
      pronouns: String(form.get("pronouns") ?? ""),
    }));
  } catch (error) {
    if (error instanceof ZodError) back({ error: error.issues[0]?.message ?? "Please check the form." });
    throw error;
  }
  back({ ok: reset ? "Saved. Your home is now open to anyone, because the household you chose no longer includes your gender." : "Saved." });
}

export async function saveHouseholdAction(form: FormData) {
  const me = await requireUser({ roles: ["host"] });
  try {
    await saveHousehold(getDb(), me.id, { household: String(form.get("household") ?? "") });
  } catch (error) {
    if (error instanceof HouseholdError) back({ error: error.message });
    if (error instanceof ZodError) back({ error: error.issues[0]?.message ?? "Please check the form." });
    throw error;
  }
  back({ ok: "Household saved." });
}
