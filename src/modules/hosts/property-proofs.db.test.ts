import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { auditLog, hostProfiles, propertyProofs, users } from "@/db/schema";
import { localDisk, type PhotoStore } from "@/modules/photos/store";
import { resetAndMigrate } from "../../../tests/db-setup";
import { getHostOnboarding } from "./onboarding";
import {
  hostProofProgress,
  listProofs,
  listProofsForStaff,
  pendingProofHosts,
  proofFileForStaff,
  proofReviewSchema,
  proofsAccepted,
  removeProof,
  reviewProof,
  uploadProof,
} from "./property-proofs";

let db: Database;
let close: () => Promise<void>;
let dir: string;
let store: PhotoStore;
const staff = { id: "staff1", roles: ["staff"] as const };
const pdf = new TextEncoder().encode("%PDF-1.7 rates notice");
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const files = async () => (await readdir(dir, { recursive: true })).filter((f) => /\.(pdf|png|jpg)$/.test(String(f)));
const actions = async (id: string) =>
  (await db.select({ a: auditLog.action }).from(auditLog).where(eq(auditLog.entityId, id))).map((r) => r.a);

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  dir = await mkdtemp(path.join(tmpdir(), "proofs-"));
  store = localDisk(dir);
  for (const id of ["owner", "renter", "staff1", "nobody"]) {
    await db.insert(users).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });
  }
  await db.insert(hostProfiles).values({ userId: "owner", authority: "owner", authorityConfirmedAt: new Date() });
  await db.insert(hostProfiles).values({ userId: "renter", authority: "tenant_with_consent", authorityConfirmedAt: new Date() });
});
afterAll(async () => {
  await close();
  await rm(dir, { recursive: true, force: true });
});

describe("proof of the right to host", () => {
  it("asks owners for ownership and residence, renters for a lease and landlord consent", async () => {
    expect((await hostProofProgress(db, "owner", "owner")).map((g) => [g.key, g.state])).toEqual([["ownership", "needed"], ["residence", "needed"]]);
    expect((await hostProofProgress(db, "renter", "tenant_with_consent")).map((g) => g.accepts)).toEqual([["lease"], ["landlord_consent"]]);
  });

  it("only takes real PDF, JPEG or PNG files that match the host's answer", async () => {
    await expect(uploadProof(db, store, "nobody", "lease", pdf)).rejects.toThrow(/About you/);
    await expect(uploadProof(db, store, "owner", "council_rates_notice", new TextEncoder().encode("<html>"))).rejects.toThrow(/PDF, JPEG or PNG/);
    await expect(uploadProof(db, store, "owner", "council_rates_notice", new Uint8Array(4 * 1024 * 1024 + 1).fill(0x25))).rejects.toThrow(/4 MB/);
    await expect(uploadProof(db, store, "owner", "lease", pdf)).rejects.toThrow(/doesn't match/);
    expect(await files()).toHaveLength(0);
  });

  it("counts the section done once every document is sent, and lets the host take one back", async () => {
    await uploadProof(db, store, "owner", "council_rates_notice", pdf);
    expect((await getHostOnboarding(db, "owner")).sections.permission).toBe(false);
    await uploadProof(db, store, "owner", "utility_bill", png);
    expect((await getHostOnboarding(db, "owner")).sections.permission).toBe(true);
    expect(await files()).toHaveLength(2);
    const [latest] = await listProofs(db, "owner");
    expect(latest).toMatchObject({ documentType: "utility_bill", contentType: "image/png", status: "pending" });
    await expect(removeProof(db, store, "renter", latest!.id)).rejects.toThrow(/isn't there/);
    await removeProof(db, store, "owner", latest!.id);
    expect(await files()).toHaveLength(1);
    expect((await getHostOnboarding(db, "owner")).sections.permission).toBe(false);
    await uploadProof(db, store, "owner", "utility_bill", png);
    expect(await actions("owner")).toEqual(["host.proof_uploaded", "host.proof_uploaded", "host.proof_removed", "host.proof_uploaded"]);
  });

  it("shows the file to staff only, never to the host themselves or other users", async () => {
    const [p] = await listProofs(db, "owner");
    expect(await proofFileForStaff(db, { id: "renter", roles: ["host"] }, p!.id)).toBeNull();
    expect(await proofFileForStaff(db, { id: "owner", roles: ["staff"] }, p!.id)).toBeNull();
    expect(await proofFileForStaff(db, staff, p!.id)).toMatchObject({ contentType: "image/png" });
    expect(await pendingProofHosts(db, ["owner", "renter"])).toEqual(new Set(["owner"]));
  });

  it("needs a reason to reject, and refuses numbers copied from the document", async () => {
    expect(proofReviewSchema.safeParse({ proofId: "1", decision: "reject" }).success).toBe(false);
    const [p] = await listProofs(db, "owner");
    await expect(reviewProof(db, store, staff, { proofId: p!.id, decision: "reject", note: "Account 1234 5678 90" })).rejects.toThrow(/numbers/);
    await expect(reviewProof(db, store, { id: "renter", roles: ["host"] }, { proofId: p!.id, decision: "accept", note: null })).rejects.toThrow(/Only the team/);
  });

  it("deletes the file as soon as staff record the outcome, keeping only type, outcome, date and checker", async () => {
    const proofs = await listProofs(db, "owner");
    const bill = proofs.find((p) => p.documentType === "utility_bill")!;
    const rates = proofs.find((p) => p.documentType === "council_rates_notice")!;
    await reviewProof(db, store, staff, { proofId: bill.id, decision: "reject", note: "Bill is older than 3 months." });
    await reviewProof(db, store, staff, { proofId: rates.id, decision: "accept", note: null });
    expect(await files()).toHaveLength(0);
    const rows = await db.select().from(propertyProofs).where(eq(propertyProofs.hostId, "owner"));
    for (const row of rows) expect(row).toMatchObject({ storageKey: null, reviewedBy: "staff1", fileDeletedAt: expect.any(Date) });
    await expect(reviewProof(db, store, staff, { proofId: rates.id, decision: "accept", note: null })).rejects.toThrow(/already been checked/);
    expect(await proofFileForStaff(db, staff, rates.id)).toBeNull();
    const progress = await hostProofProgress(db, "owner", "owner");
    expect(progress.map((g) => [g.state, g.note])).toEqual([["accepted", null], ["rejected", "Bill is older than 3 months."]]);
    expect(proofsAccepted(progress)).toBe(false);
    expect((await listProofsForStaff(db, "owner"))[0]).toMatchObject({ reviewedBy: "staff1", hasFile: null });
  });

  it("lets the host send a better document after a rejection, then counts it accepted", async () => {
    await uploadProof(db, store, "owner", "bank_statement", pdf);
    const [statement] = await listProofs(db, "owner");
    await reviewProof(db, store, staff, { proofId: statement!.id, decision: "accept", note: null });
    expect(proofsAccepted(await hostProofProgress(db, "owner", "owner"))).toBe(true);
  });

  it("freezes documents while the application is with the team", async () => {
    await uploadProof(db, store, "renter", "lease", pdf);
    await db.update(hostProfiles).set({ status: "submitted" }).where(eq(hostProfiles.userId, "renter"));
    await expect(uploadProof(db, store, "renter", "landlord_consent", pdf)).rejects.toThrow(/with our team/);
    const [lease] = await listProofs(db, "renter");
    await expect(removeProof(db, store, "renter", lease!.id)).rejects.toThrow(/with our team/);
    expect(await files()).toHaveLength(1);
  });
});
