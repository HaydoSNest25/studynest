import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { affordabilityLines, hostBackgroundChecks, identityChecks, hostProfiles, incomeDocuments, listings, profiles, studentProfiles, studentVerifications, userRoles, users } from "@/db/schema";
import { assessmentSchema, currentAssessment, incomeFileForStaff, recordAssessment, rentBadge, uploadIncomeDocument } from "@/modules/affordability/affordability";
import { localDisk, type PhotoStore } from "@/modules/photos/store";
import { resetAndMigrate } from "../../../tests/db-setup";
import { applicationForHost, applyBlockers, applyForRoom, decideApplication, listForHost, withdrawApplication } from "./applications";

let db: Database;
let close: () => Promise<void>;
let dir: string;
let store: PhotoStore;
let room: number;
const now = new Date("2027-01-10T00:00:00Z");
const staff = { id: "staff1", roles: ["staff"] as const };
const stu = { id: "stu", roles: ["student"] as const };
const pdf = new TextEncoder().encode("%PDF-1.7 payslip");

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  dir = await mkdtemp(path.join(tmpdir(), "income-"));
  store = localDisk(dir);
  for (const [id, role] of [["host1", "host"], ["stu", "student"], ["new", "student"], ["staff1", "staff"]] as const) {
    await db.insert(users).values({ id, name: `${id} Person`, email: `${id}@example.com`, emailVerified: true });
    await db.insert(userRoles).values({ userId: id, role });
  }
  await db.insert(profiles).values({ userId: "stu", givenName: "Sam", phone: "0412345678" });
  await db.insert(studentProfiles).values({
    userId: "stu",
    about: "Nursing student, tidy and quiet.",
    adultConfirmedAt: now,
    studyType: "university",
    institution: "CSU",
    course: "Nursing",
    studyStartsOn: "2027-02-20",
    preferredTown: "Wagga Wagga",
    budgetMaxCents: 26000,
    moveInFrom: "2027-02-15",
    stayWeeks: 40,
    accommodationTypes: ["room_in_home"],
    needsParking: false,
    smokes: false,
    rhythm: "early",
    vibe: "quiet",
    accessNeeds: ["step_free"],
    emergencyName: "Mum",
    emergencyPhone: "0400000000",
    emergencyRelationship: "Mum",
  });
  await db.insert(studentVerifications).values({ userId: "stu", method: "institution_email", institutionEmail: "sam@csu.edu.au", status: "verified", verifiedAt: now, expiresAt: new Date("2028-01-10") });
  await db.insert(hostProfiles).values({ userId: "host1", status: "approved", adultsInHome: 1 });
  await db.insert(hostBackgroundChecks).values({ hostId: "host1", subjectName: "Host", subjectIsHost: true, provider: "manual", status: "clear", checkedOn: "2026-01-01", expiresOn: "2099-01-01" });
  const [l] = await db
    .insert(listings)
    .values({ hostId: "host1", status: "approved", accommodationType: "room_in_home", title: "Sunny room", suburb: "Kooringal", town: "Wagga Wagga", weeklyPriceCents: 25000, availableFrom: "2027-02-01", minWeeks: 4, maxWeeks: 52 })
    .returning({ id: listings.id });
  room = l!.id;
});
afterAll(async () => {
  await close();
  await rm(dir, { recursive: true, force: true });
});

describe("applying", () => {
  it("needs a complete profile and a student check first", async () => {
    expect((await applyBlockers(db, "new", now)).map((b) => b.text)).toEqual(["Finish your profile", "Show you're a student"]);
    await expect(applyForRoom(db, { id: "new", roles: ["student"] }, { listingId: room, moveInOn: "2027-02-15", weeks: 40, message: "Hello, I would love to stay here." }, now)).rejects.toThrow(/Before you apply/);
  });

  it("asks for photo ID once, before the first application, when Stripe checks are on (D-068)", async () => {
    const texts = async () => (await applyBlockers(db, stu.id, now, { photoId: true })).map((b) => b.text);
    expect(await texts()).toEqual(["Verify your photo ID"]);
    await db.insert(identityChecks).values({ userId: stu.id, method: "stripe_identity", nameMatches: true, photoMatches: true });
    expect(await texts()).toEqual([]);
  });

  it("checks dates and stay length against the room", async () => {
    const base = { listingId: room, moveInOn: "2027-02-15", weeks: 40, message: "Hello, I would love to stay here." };
    await expect(applyForRoom(db, stu, { ...base, weeks: 2 }, now)).rejects.toThrow(/shortest stay here is 4/);
    await expect(applyForRoom(db, stu, { ...base, moveInOn: "2027-01-01" }, now)).rejects.toThrow(/from today/);
    await expect(applyForRoom(db, stu, { ...base, moveInOn: "2027-01-12" }, now)).rejects.toThrow(/available from 2027-02-01/);
  });

  it("creates one open application, hides contact details, and lets the student withdraw", async () => {
    const { application } = await applyForRoom(db, stu, { listingId: room, moveInOn: "2027-02-15", weeks: 40, message: "Hi! Call me on 0412 345 678 about the room please." }, now);
    expect(application.message).not.toContain("0412 345 678");
    expect(application.weeklyPriceCents).toBe(25000);
    await expect(applyForRoom(db, stu, { listingId: room, moveInOn: "2027-02-15", weeks: 40, message: "Applying again for the same room." }, now)).rejects.toThrow(/already applied/);
    await withdrawApplication(db, "stu", application.id, now);
    await expect(withdrawApplication(db, "stu", application.id, now)).rejects.toThrow(/already closed/);
  });
});

describe("what the host sees", () => {
  it("shows badges and the profile, never income details or contact details", async () => {
    const { application } = await applyForRoom(db, stu, { listingId: room, moveInOn: "2027-02-15", weeks: 40, message: "Hello again, still keen on the room." }, now);
    const [row] = await listForHost(db, "host1", now);
    expect(row).toMatchObject({ verified: true, rent: "unchecked", studentName: "Sam" });
    const view = await applicationForHost(db, "host1", application.id, now);
    expect(view!.student).toMatchObject({ firstName: "Sam", course: "Nursing", accessNeeds: ["step_free"] });
    expect(JSON.stringify(view)).not.toMatch(/0412345678|0400000000|stu@example.com/);
    expect(await applicationForHost(db, "staff1", application.id, now)).toBeNull();

    await decideApplication(db, "host1", { applicationId: application.id, decision: "shortlist", reason: null }, now);
    await expect(decideApplication(db, "new", { applicationId: application.id, decision: "decline", reason: null }, now)).rejects.toThrow(/isn't there/);
    const out = await decideApplication(db, "host1", { applicationId: application.id, decision: "decline", reason: "Room went to someone starting earlier." }, now);
    expect(out.status).toBe("declined");
  });
});

describe("proof of income and the affordability check", () => {
  it("records the working, deletes the documents, and gives hosts only a badge", async () => {
    await uploadIncomeDocument(db, store, "stu", "payslip", pdf, now);
    await uploadIncomeDocument(db, store, "stu", "centrelink_statement", pdf, now);
    expect((await readdir(dir, { recursive: true })).filter((f) => String(f).endsWith(".pdf"))).toHaveLength(2);
    const [doc] = await db.select().from(incomeDocuments).where(eq(incomeDocuments.studentId, "stu"));
    expect(await incomeFileForStaff(db, { id: "host1", roles: ["host"] }, doc!.id)).toBeNull();
    expect(await incomeFileForStaff(db, staff, doc!.id)).not.toBeNull();

    const input = assessmentSchema.parse({
      studentId: "stu",
      lines: [
        { category: "wages", description: "Part-time retail", amount: "300", frequency: "weekly" },
        { category: "centrelink", amount: "$700.00", frequency: "fortnightly" },
      ],
      savings: "2,000",
      guarantor: "",
      note: "Two payslips and a Centrelink statement seen.",
    });
    await expect(recordAssessment(db, store, { id: "stu", roles: ["staff"] }, input, now)).rejects.toThrow(/Someone else/);
    const result = await recordAssessment(db, store, staff, input, now);
    expect(result.working).toMatchObject({ weeklyIncomeCents: 65000, maxWeeklyRentCents: 32500, maxRentPercent: 50 });
    expect(result.documentsDeleted).toBe(2);
    expect((await readdir(dir, { recursive: true })).filter((f) => String(f).endsWith(".pdf"))).toHaveLength(0);
    expect(await db.select().from(affordabilityLines)).toHaveLength(2);

    const a = await currentAssessment(db, "stu", now);
    expect(a).toMatchObject({ weeklyIncomeCents: 65000, savingsCents: 200000, validUntil: "2027-07-10" });
    expect(rentBadge(a, 25000, 40)).toBe("covered");
    expect(rentBadge(a, 40000, 40)).toBe("stretch");
    expect(await currentAssessment(db, "stu", new Date("2027-07-11T00:00:00Z"))).toBeNull();

    await applyForRoom(db, stu, { listingId: room, moveInOn: "2027-02-15", weeks: 40, message: "Third time lucky, still keen please." }, now);
    const rows = await listForHost(db, "host1", now);
    expect(rows[0]!.rent).toBe("covered");
    expect(JSON.stringify(rows)).not.toMatch(/65000|centrelink|wages/i);
  });
});
