import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { auditLog, hostProfiles, profiles, users } from "@/db/schema";
import { resetAndMigrate } from "../../../tests/db-setup";
import { getGender, HouseholdError, saveGender, saveHousehold } from "./gender";

let db: Database;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  await db.insert(users).values([
    { id: "h", name: "Hana Host", email: "h@example.com", emailVerified: true },
    { id: "m", name: "Max Host", email: "m@example.com", emailVerified: true },
  ]);
  await db.insert(hostProfiles).values([{ userId: "h" }, { userId: "m" }]);
});
afterAll(async () => close());

describe("gender and households", () => {
  it("saves optional gender and pronouns, dropping a self-description unless chosen", async () => {
    await saveGender(db, "h", { gender: "woman", genderDescribed: "ignored", pronouns: "she/her" });
    expect(await getGender(db, "h")).toEqual({ gender: "woman", genderDescribed: null, pronouns: "she/her" });
    await expect(saveGender(db, "h", { gender: "woman", pronouns: "<script>" })).rejects.toThrow();
  });

  it("only women hosts can choose a women-only home", async () => {
    await saveHousehold(db, "h", { household: "women" });
    await saveGender(db, "m", { gender: "man" });
    await expect(saveHousehold(db, "m", { household: "women" })).rejects.toBeInstanceOf(HouseholdError);
    await saveHousehold(db, "m", { household: "men" });
  });

  it("resets the household if a host's gender changes, and logs the change", async () => {
    const { householdReset } = await saveGender(db, "h", { gender: "man" });
    expect(householdReset).toBe(true);
    const [h] = await db.select().from(hostProfiles).where(eq(hostProfiles.userId, "h"));
    expect(h!.householdGender).toBe("anyone");
    const log = await db.select().from(auditLog).where(eq(auditLog.action, "profile.gender_changed"));
    expect(log.map((l) => l.details)).toContainEqual({ from: "woman", to: "man", householdReset: true });
    expect(await db.select().from(profiles)).toHaveLength(2);
  });
});
