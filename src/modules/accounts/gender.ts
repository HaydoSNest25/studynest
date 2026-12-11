// Gender, pronouns and same-gender households (D-055, Hayden 11 Dec 2026).
// - Everything is optional and self-declared.
// - Gender is never shown to anyone (hosts, students or the public). It is only used to
//   match students to homes whose host chose a same-gender household.
// - A host may only choose a household that includes their own gender: women-only for
//   women, women and non-binary for women and non-binary hosts, men-only for men. This
//   stops, for example, a man listing a "women only" home.
// - Pronouns are optional and are shown next to a person's name.
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { auditLog, genderIdentity, hostProfiles, householdGender, profiles } from "@/db/schema";

import { householdChoices } from "./gender-rules";
export * from "./gender-rules";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Please keep this under ${max} characters.`)
    .optional()
    .transform((v) => v || null);

export const genderSchema = z
  .object({
    gender: z
      .string()
      .optional()
      .transform((v) => v || null)
      .pipe(z.enum(genderIdentity.enumValues, { error: "Choose an option." }).nullable()),
    genderDescribed: optionalText(60),
    pronouns: optionalText(40).pipe(z.string().regex(/^[\p{L} /,.'-]*$/u, "Use letters and slashes only, like she/her.").nullable()),
  })
  .transform((v) => ({ ...v, genderDescribed: v.gender === "self_described" ? v.genderDescribed : null }));

export async function getGender(db: Pick<Database, "select">, userId: string) {
  const [row] = await db.select({ gender: profiles.gender, genderDescribed: profiles.genderDescribed, pronouns: profiles.pronouns }).from(profiles).where(eq(profiles.userId, userId));
  return row ?? { gender: null, genderDescribed: null, pronouns: null };
}

/**
 * Saves gender and pronouns. If a host's new gender no longer fits the household they
 * chose, the household goes back to "Open to anyone". Changes are kept in the activity
 * log (staff only), so repeated switching can be spotted.
 */
export async function saveGender(db: Database, userId: string, raw: unknown) {
  const input = genderSchema.parse(raw);
  return db.transaction(async (tx) => {
    const before = await getGender(tx, userId);
    await tx
      .insert(profiles)
      .values({ userId, ...input })
      .onConflictDoUpdate({ target: profiles.userId, set: { ...input, updatedAt: new Date() } });
    let householdReset = false;
    const [host] = await tx.select({ household: hostProfiles.householdGender }).from(hostProfiles).where(eq(hostProfiles.userId, userId));
    if (host && !householdChoices(input.gender).includes(host.household)) {
      await tx.update(hostProfiles).set({ householdGender: "anyone", updatedAt: new Date() }).where(eq(hostProfiles.userId, userId));
      householdReset = true;
    }
    if (before.gender !== input.gender) {
      await tx.insert(auditLog).values({
        actorUserId: userId,
        action: "profile.gender_changed",
        entityType: "user",
        entityId: userId,
        details: { from: before.gender, to: input.gender, householdReset },
      });
    }
    return { householdReset };
  });
}

export const householdSchema = z.object({ household: z.enum(householdGender.enumValues, { error: "Choose who can live in your home." }) });

export class HouseholdError extends Error {}

export async function saveHousehold(db: Database, userId: string, raw: unknown) {
  const { household } = householdSchema.parse(raw);
  const { gender } = await getGender(db, userId);
  if (!householdChoices(gender).includes(household)) {
    throw new HouseholdError("You can only choose a household that includes your own gender. Check Gender and pronouns first.");
  }
  const [row] = await db.update(hostProfiles).set({ householdGender: household, updatedAt: new Date() }).where(eq(hostProfiles.userId, userId)).returning({ id: hostProfiles.userId });
  if (!row) throw new HouseholdError("Start your host profile first.");
  await db.insert(auditLog).values({ actorUserId: userId, action: "host.household_changed", entityType: "user", entityId: userId, details: { household } });
}
