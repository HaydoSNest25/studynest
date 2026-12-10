import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Database } from "@/db/client";
import { auditLog, campuses, studentProfiles, users } from "@/db/schema";
import { resetAndMigrate } from "../../../tests/db-setup";
import { addCampus, getStudentProfile, listCampuses, locateCampus, saveStudentSection, setCampusActive } from "./profile";

let db: Database;
let close: () => Promise<void>;
let campusId: number;

const about = { givenName: "Ari", familyName: "Student", phone: "0412 345 678", about: "First-year nursing student from Griffith, tidy, quiet, and keen on cooking.", adult: "on" };
const needs = {
  preferredTown: "Wagga Wagga",
  budgetMaxCents: "$260",
  moveInFrom: "2027-02-15",
  stayWeeks: "40",
  accommodationTypes: ["room_in_home", "granny_flat"],
  needsParking: "no",
  needsPrivateBathroom: "no",
  needsFurnished: "yes",
};
const living = { smokes: "no", pet: "", rhythm: "early", vibe: "quiet" };
const emergency = { emergencyName: "Sam Student", emergencyPhone: "0498 765 432", emergencyRelationship: "Mum" };

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  for (const id of ["ari", "staff1"]) await db.insert(users).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });
});
afterAll(async () => close());

describe("campuses", () => {
  it("are added by staff and placed on the map when Google finds them", async () => {
    const geocode = vi.fn(async () => ({ lat: -35.06, lng: 147.35 }));
    const result = await addCampus(db, "staff1", { institution: "Charles Sturt University", name: "Wagga Wagga campus", town: "Wagga Wagga", address: "Boorooma Street" }, geocode);
    campusId = result.id;
    expect(result.located).toBe(true);
    expect(geocode).toHaveBeenCalledWith("Boorooma Street, Wagga Wagga NSW, Australia");
    await expect(addCampus(db, "staff1", { institution: "Charles Sturt University", name: "Wagga Wagga campus", town: "Wagga Wagga", address: "Boorooma Street" }, null)).rejects.toThrow(/already/);
  });

  it("still saves when the lookup fails, and can be placed later", async () => {
    const r = await addCampus(db, "staff1", { institution: "TAFE NSW", name: "Wagga Wagga", town: "Wagga Wagga", address: "Macleay Street" }, async () => {
      throw new Error("quota");
    });
    expect(r.located).toBe(false);
    await locateCampus(db, "staff1", r.id, async () => ({ lat: -35.1, lng: 147.37 }));
    const [row] = await db.select().from(campuses).where(eq(campuses.id, r.id));
    expect(row!.latitude).toBe(-35.1);
    await setCampusActive(db, "staff1", r.id, false);
    expect((await listCampuses(db)).map((c) => c.id)).toEqual([campusId]);
  });
});

describe("student profile", () => {
  it("starts empty", async () => {
    const state = await getStudentProfile(db, "ari");
    expect(state.complete).toBe(false);
    expect(Object.values(state.sections).every((v) => !v)).toBe(true);
  });

  it("needs students to confirm they're 18 or over", async () => {
    const r = await saveStudentSection(db, "ari", "about", { ...about, adult: undefined });
    expect(r.ok || r.fieldErrors?.adult).toMatch(/18 or over/);
  });

  it("asks for a campus or a typed place, and sensible dates", async () => {
    const none = await saveStudentSection(db, "ari", "study", { studyType: "university", course: "Nursing", studyStartsOn: "2027-02-22" });
    expect(none.ok || none.fieldErrors?.institution).toMatch(/campus/);
    const backwards = await saveStudentSection(db, "ari", "study", { studyType: "university", campusId: String(campusId), course: "Nursing", studyStartsOn: "2027-02-22", studyEndsOn: "2026-01-01" });
    expect(backwards.ok || backwards.fieldErrors?.studyEndsOn).toMatch(/before/);
  });

  it("explains budget mistakes and stores money as cents", async () => {
    const bad = await saveStudentSection(db, "ari", "needs", { ...needs, budgetMaxCents: "20", accommodationTypes: [] });
    expect(bad.ok).toBe(false);
    if (bad.ok) return;
    expect(Object.keys(bad.fieldErrors!).sort()).toEqual(["accommodationTypes", "budgetMaxCents"]);
    expect(await saveStudentSection(db, "ari", "needs", needs)).toEqual({ ok: true });
    const [row] = await db.select().from(studentProfiles).where(eq(studentProfiles.userId, "ari"));
    expect(row!.budgetMaxCents).toBe(26000);
    expect(row!.accommodationTypes).toEqual(["room_in_home", "granny_flat"]);
  });

  it("is complete once every section is saved, with an audit trail", async () => {
    expect(await saveStudentSection(db, "ari", "about", about)).toEqual({ ok: true });
    expect(await saveStudentSection(db, "ari", "study", { studyType: "university", campusId: String(campusId), institution: "ignored", course: "Nursing", studyStartsOn: "2027-02-22" })).toEqual({ ok: true });
    expect(await saveStudentSection(db, "ari", "living", living)).toEqual({ ok: true });
    expect((await getStudentProfile(db, "ari")).complete).toBe(false);
    expect(await saveStudentSection(db, "ari", "emergency", emergency)).toEqual({ ok: true });
    const state = await getStudentProfile(db, "ari");
    expect(state.complete).toBe(true);
    expect(state.personal.phone).toBe("0412345678");
    expect(state.student!.institution).toBeNull();
    expect(state.campus!.name).toBe("Wagga Wagga campus");
    const audits = await db.select({ a: auditLog.action }).from(auditLog).where(eq(auditLog.entityId, "ari"));
    expect(audits.length).toBeGreaterThanOrEqual(5);
  });

  it("won't take a campus staff have hidden", async () => {
    const hidden = (await listCampuses(db, false)).find((c) => !c.active)!;
    const r = await saveStudentSection(db, "ari", "study", { studyType: "tafe", campusId: String(hidden.id), course: "Cert IV", studyStartsOn: "2027-02-01" });
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/isn't on our list/) });
  });
});
