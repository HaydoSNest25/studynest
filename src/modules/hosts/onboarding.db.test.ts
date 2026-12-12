import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { auditLog, hostIdentitySessions, identityChecks, users } from "@/db/schema";
import { localDisk, type PhotoStore } from "@/modules/photos/store";
import { resetAndMigrate } from "../../../tests/db-setup";
import { listProofs, reviewProof, uploadProof } from "./property-proofs";
import {
  getHostForReview,
  getHostOnboarding,
  HostError,
  identityCheckSchema,
  listHosts,
  recordIdentityCheck,
  reviewHost,
  reviewSchema,
  saveSection,
  submitForReview,
} from "./onboarding";

let db: Database;
let close: () => Promise<void>;
let dir: string;
let store: PhotoStore;
const pdf = new TextEncoder().encode("%PDF-1.4 test document");

const about = {
  givenName: "Jo",
  familyName: "Host",
  phone: "0412 345 678",
  town: "Wagga Wagga",
  suburb: "Turvey Park",
  postcode: "2650",
  about: "Retired teacher with a quiet home, a vegie garden and a spare room near the hospital.",
};
const home = { propertyType: "house", adultsInHome: "2", childrenInHome: "0", petsInHome: "One old dog", smokingInHome: "no" };
const permission = { authority: "owner", confirm: "on" };
const safety = { smokeAlarmsWorking: "yes", bedroomExitSafe: "yes", noKnownHazards: "yes", insuranceChecked: "yes" };

async function makeUser(id: string) {
  await db.insert(users).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });
}

async function fillAll(userId: string) {
  for (const [section, data] of [["about", about], ["home", home], ["permission", permission], ["safety", safety]] as const) {
    expect(await saveSection(db, userId, section, data)).toEqual({ ok: true });
  }
  // An owner sends proof of ownership and of living there (D-016).
  await uploadProof(db, store, userId, "council_rates_notice", pdf);
  await uploadProof(db, store, userId, "utility_bill", pdf);
}

async function acceptProofs(userId: string) {
  for (const p of await listProofs(db, userId)) {
    if (p.status === "pending") await reviewProof(db, store, { id: "staff1", roles: ["staff"] }, { proofId: p.id, decision: "accept", note: null });
  }
}

const actions = async (id: string) =>
  (await db.select({ a: auditLog.action }).from(auditLog).where(eq(auditLog.entityId, id))).map((r) => r.a);

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  dir = await mkdtemp(path.join(tmpdir(), "onboarding-"));
  store = localDisk(dir);
  for (const id of ["jo", "sam", "staff1", "kim"]) await makeUser(id);
});
afterAll(async () => {
  await close();
  await rm(dir, { recursive: true, force: true });
});

describe("host onboarding", () => {
  it("starts as an empty draft", async () => {
    const state = await getHostOnboarding(db, "jo");
    expect(state.status).toBe("draft");
    expect(state.editable).toBe(true);
    expect(state.readyToSubmit).toBe(false);
    expect(Object.values(state.sections)).toEqual([false, false, false, false]);
  });

  it("explains mistakes field by field", async () => {
    const result = await saveSection(db, "jo", "about", { ...about, phone: "12", postcode: "26", about: "hi" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.fieldErrors!).sort()).toEqual(["about", "phone", "postcode"]);
  });

  it("requires working smoke alarms and an explanation for other 'no' answers", async () => {
    const noAlarms = await saveSection(db, "jo", "safety", { ...safety, smokeAlarmsWorking: "no" });
    expect(noAlarms.ok || noAlarms.fieldErrors?.smokeAlarmsWorking).toMatch(/required by law/);
    const noInsurance = await saveSection(db, "jo", "safety", { ...safety, insuranceChecked: "no" });
    expect(noInsurance.ok || noInsurance.fieldErrors?.safetyNotes).toBeTruthy();
    const explained = await saveSection(db, "jo", "safety", { ...safety, insuranceChecked: "no", safetyNotes: "Calling my insurer Monday." });
    expect(explained).toEqual({ ok: true });
  });

  it("needs the permission box ticked", async () => {
    const result = await saveSection(db, "jo", "permission", { authority: "owner" });
    expect(result.ok || result.fieldErrors?.confirm).toMatch(/permission/);
  });

  it("won't submit until every section is done", async () => {
    await expect(submitForReview(db, "jo")).rejects.toThrow(HostError);
  });

  it("saves sections, normalises the phone number and submits", async () => {
    await fillAll("jo");
    const state = await getHostOnboarding(db, "jo");
    expect(state.personal.phone).toBe("0412345678");
    expect(state.readyToSubmit).toBe(true);
    await submitForReview(db, "jo");
    const after = await getHostOnboarding(db, "jo");
    expect(after.status).toBe("submitted");
    expect(after.editable).toBe(false);
    expect(await actions("jo")).toContain("host.submitted");
  });

  it("freezes answers while under review", async () => {
    const result = await saveSection(db, "jo", "about", about);
    expect(result).toMatchObject({ ok: false, error: expect.stringMatching(/review/) });
  });
});

describe("staff review", () => {
  it("lists submitted hosts for review", async () => {
    const list = await listHosts(db, "submitted");
    expect(list.map((h) => h.userId)).toEqual(["jo"]);
    expect(list[0]!.town).toBe("Wagga Wagga");
  });

  it("won't approve before an ID check is recorded", async () => {
    await expect(reviewHost(db, { userId: "jo", decision: "approve", note: null, actorId: "staff1" })).rejects.toThrow(/photo ID/);
  });

  it("records that ID was seen, without keeping document numbers", async () => {
    const input = identityCheckSchema.parse({ method: "video_call", documentType: "driver_licence", nameMatches: "on", photoMatches: "on", note: "Licence 12345678" });
    await expect(recordIdentityCheck(db, { ...input, userId: "jo", actorId: "staff1" })).rejects.toThrow(/ID numbers/);
    const clean = identityCheckSchema.parse({ method: "video_call", documentType: "driver_licence", nameMatches: "on", photoMatches: "on", note: "NSW licence, current" });
    await recordIdentityCheck(db, { ...clean, userId: "jo", actorId: "staff1" });
    const rows = await db.select().from(identityChecks).where(eq(identityChecks.userId, "jo"));
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0]!)).not.toContain("documentNumber");
    expect(identityCheckSchema.safeParse({ method: "video_call", documentType: "passport" }).success).toBe(false);
  });

  it("doesn't let staff check or approve themselves", async () => {
    const input = identityCheckSchema.parse({ method: "in_person", documentType: "passport", nameMatches: "on", photoMatches: "on" });
    await expect(recordIdentityCheck(db, { ...input, userId: "jo", actorId: "jo" })).rejects.toThrow(/Someone else/);
    await expect(reviewHost(db, { userId: "jo", decision: "approve", note: null, actorId: "jo" })).rejects.toThrow(/Someone else/);
  });

  it("needs a note to ask for changes, then lets the host edit and resubmit", async () => {
    expect(reviewSchema.safeParse({ decision: "request_changes" }).success).toBe(false);
    const result = await reviewHost(db, { userId: "jo", decision: "request_changes", note: "Please add more about the room.", actorId: "staff1" });
    expect(result).toMatchObject({ status: "changes_requested", email: "jo@example.com" });
    const state = await getHostOnboarding(db, "jo");
    expect(state.editable).toBe(true);
    expect(state.host!.reviewNote).toBe("Please add more about the room.");
    expect(await saveSection(db, "jo", "about", { ...about, about: `${about.about} The room has a desk.` })).toEqual({ ok: true });
    await submitForReview(db, "jo");
    expect((await getHostOnboarding(db, "jo")).host!.reviewNote).toBeNull();
  });

  it("needs Stripe's photo ID for a person; staff only confirm a name mismatch Stripe flagged", async () => {
    // jo has only a staff-recorded check, which isn't enough on its own (D-067).
    await expect(reviewHost(db, { userId: "jo", decision: "approve", note: null, actorId: "staff1" })).rejects.toThrow(/photo ID/);
    await db.insert(hostIdentitySessions).values({ userId: "jo", stripeSessionId: "vs_testjo", status: "verified", nameMatches: false, adult: true });
  });

  it("won't approve until staff accept the host's documents", async () => {
    await expect(reviewHost(db, { userId: "jo", decision: "approve", note: null, actorId: "staff1" })).rejects.toThrow(/documents/);
  });

  it("approves with a full audit trail", async () => {
    await acceptProofs("jo");
    await reviewHost(db, { userId: "jo", decision: "approve", note: null, actorId: "staff1" });
    const review = await getHostForReview(db, "jo");
    expect(review!.status).toBe("approved");
    expect(review!.identityChecks[0]!.checkedBy).toBe("staff1");
    expect(await actions("jo")).toEqual(
      expect.arrayContaining(["host.submitted", "host.identity_checked", "host.changes_requested", "host.approved"]),
    );
    await expect(reviewHost(db, { userId: "jo", decision: "decline", note: "x", actorId: "staff1" })).rejects.toThrow(/submitted/);
  });

  it("can decline with a reason", async () => {
    await fillAll("sam");
    await submitForReview(db, "sam");
    const result = await reviewHost(db, { userId: "sam", decision: "decline", note: "Room is not separate.", actorId: "staff1" });
    expect(result.status).toBe("declined");
    expect((await getHostOnboarding(db, "sam")).editable).toBe(false);
  });

  it("lets an organisation in on its ABN and documents, without a personal photo ID", async () => {
    await makeUser("org1");
    const orgAbout = { ...about, kind: "student_accommodation", organisationName: "Campus Living Co" };
    const bad = await saveSection(db, "org1", "about", { ...orgAbout, organisationAbn: "12 345 678 901" });
    expect(bad).toMatchObject({ ok: false, fieldErrors: { organisationAbn: expect.any(String) } });
    expect(await saveSection(db, "org1", "about", { ...orgAbout, organisationAbn: "85 693 700 364" })).toEqual({ ok: true });
    for (const [section, data] of [["home", home], ["permission", permission], ["safety", safety]] as const) {
      expect(await saveSection(db, "org1", section, data)).toEqual({ ok: true });
    }
    const before = await getHostOnboarding(db, "org1");
    expect(before.host!.organisationAbn).toBe("85693700364");
    expect(before.proofs.map((g) => g.key)).toEqual(["organisation", "representative", "ownership"]);
    expect(before.readyToSubmit).toBe(false);
    await uploadProof(db, store, "org1", "business_registration", pdf);
    await uploadProof(db, store, "org1", "organisation_authority", pdf);
    await uploadProof(db, store, "org1", "title_search", pdf);
    await submitForReview(db, "org1");
    expect(await reviewHost(db, { userId: "org1", decision: "approve", note: null, actorId: "staff1" }).catch((e: Error) => e.message)).toMatch(/organisation's documents/);
    await acceptProofs("org1");
    expect((await getHostForReview(db, "org1"))!.identityOk).toBe(true);
    await reviewHost(db, { userId: "org1", decision: "approve", note: null, actorId: "staff1" });
    expect((await getHostOnboarding(db, "org1")).status).toBe("approved");
  });

  it("returns nothing for someone who never started", async () => {
    expect(await getHostForReview(db, "kim")).toBeNull();
    expect(HostError).toBeDefined();
  });
});
