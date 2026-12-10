import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Database } from "@/db/client";
import { auditLog, hostIdentitySessions, hostProfiles, identityChecks, profiles, propertyProofs, users } from "@/db/schema";
import { resetAndMigrate } from "../../../tests/db-setup";
import { reviewHost } from "../hosts/onboarding";
import { getIdentitySession, IdentityError, identityState, refreshIdentityCheck, startIdentityCheck } from "./identity";
import type { IdentitySession, StripeIdentity, VerifiedPerson } from "./stripe-identity";

let db: Database;
let close: () => Promise<void>;
let n = 0; // session ids are unique across every fake
const today = new Date("2026-12-10T00:00:00Z");

function fakeStripe(session: Partial<IdentitySession> = {}, person: VerifiedPerson = { firstName: "Jo Anne", lastName: "Host", dob: { day: 1, month: 1, year: 1970 } }) {
  const state: IdentitySession = { id: "vs_A1", livemode: false, status: "requires_input", url: "https://verify.stripe.com/start/a", lastErrorCode: null, ...session };
  const client = {
    state,
    createSession: vi.fn(async () => ({ ...state, id: `vs_NEW${++n}` })),
    retrieveSession: vi.fn(async (id: string) => ({ ...state, id })),
    verifiedPerson: vi.fn(async () => person),
  };
  return client satisfies StripeIdentity;
}

const returnUrl = "http://localhost:3000/host/identity/return";
const audits = async (id: string) =>
  (await db.select({ a: auditLog.action }).from(auditLog).where(eq(auditLog.entityId, id))).map((r) => r.a);

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  for (const [id, status] of [["jo", "submitted"], ["kid", "submitted"], ["done", "approved"], ["staff", "approved"]] as const) {
    await db.insert(users).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });
    await db.insert(hostProfiles).values({ userId: id, status });
    await db.insert(profiles).values({ userId: id, givenName: id === "kid" ? "Sam" : "Jo", familyName: "Host" });
  }
});
afterAll(async () => close());

describe("Stripe Identity for hosts", () => {
  it("only runs while an application is open", async () => {
    await expect(startIdentityCheck(db, fakeStripe(), { userId: "done", returnUrl })).rejects.toThrow(IdentityError);
  });

  it("starts a session, then reuses it while Stripe is waiting for the host", async () => {
    const stripe = fakeStripe();
    const url = await startIdentityCheck(db, stripe, { userId: "jo", returnUrl });
    expect(url).toBe("https://verify.stripe.com/start/a");
    expect(stripe.createSession).toHaveBeenCalledWith({ userId: "jo", returnUrl });
    const first = await getIdentitySession(db, "jo");
    expect(identityState(first)).toBe("in_progress");
    await startIdentityCheck(db, stripe, { userId: "jo", returnUrl });
    expect(stripe.createSession).toHaveBeenCalledTimes(1);
  });

  it("records a pass as an ID check that lets staff approve, keeping only yes/no answers", async () => {
    const stripe = fakeStripe({ status: "verified", url: null });
    const before = await getIdentitySession(db, "jo");
    const row = await refreshIdentityCheck(db, stripe, "jo", "jo", today);
    expect(stripe.retrieveSession).toHaveBeenCalledWith(before!.stripeSessionId);
    expect(row).toMatchObject({ status: "verified", nameMatches: true, adult: true });
    expect(identityState(row)).toBe("passed");
    const checks = await db.select().from(identityChecks).where(eq(identityChecks.userId, "jo"));
    expect(checks).toHaveLength(1);
    expect(checks[0]).toMatchObject({ method: "stripe_identity", documentType: null, checkedBy: null });
    // Refreshing again changes nothing and doesn't double-record.
    await refreshIdentityCheck(db, stripe, "jo", "jo", today);
    expect(await db.select().from(identityChecks).where(eq(identityChecks.userId, "jo"))).toHaveLength(1);
    expect(await audits("jo")).toEqual(["host.identity_started", "host.identity_checked"]);
    // Staff can now approve (once the host's documents are accepted too, D-016).
    await db.update(hostProfiles).set({ authority: "authorised_manager" }).where(eq(hostProfiles.userId, "jo"));
    await db.insert(propertyProofs).values({
      hostId: "jo", documentType: "owner_authority", status: "accepted", contentType: "application/pdf", sizeBytes: 10,
      reviewedBy: "staff", reviewedAt: today, fileDeletedAt: today,
    });
    await expect(reviewHost(db, { decision: "approve", note: null, userId: "jo", actorId: "staff" })).resolves.toMatchObject({ status: "approved" });
  });

  it("leaves a name mismatch or an under-18 result for staff", async () => {
    await startIdentityCheck(db, fakeStripe(), { userId: "kid", returnUrl });
    const stripe = fakeStripe({ status: "verified" }, { firstName: "Jo", lastName: "Host", dob: { day: 1, month: 1, year: 2010 } });
    const row = await refreshIdentityCheck(db, stripe, "kid", "kid", today);
    expect(row).toMatchObject({ nameMatches: false, adult: false });
    expect(identityState(row)).toBe("needs_staff");
    expect(await db.select().from(identityChecks).where(eq(identityChecks.userId, "kid"))).toHaveLength(0);
    await expect(reviewHost(db, { decision: "approve", note: null, userId: "kid", actorId: "staff" })).rejects.toThrow(/ID check/);
  });

  it("offers a fresh session after a failed attempt", async () => {
    await db.update(hostIdentitySessions).set({ status: "requires_input", lastErrorCode: "document_unverified_other" }).where(eq(hostIdentitySessions.userId, "kid"));
    const row = await getIdentitySession(db, "kid");
    expect(identityState(row)).toBe("retry");
    const stripe = fakeStripe();
    await startIdentityCheck(db, stripe, { userId: "kid", returnUrl });
    expect(stripe.createSession).toHaveBeenCalledTimes(1);
    expect(await getIdentitySession(db, "kid")).toMatchObject({ lastErrorCode: null, nameMatches: null, status: "requires_input" });
  });

  it("refuses live-mode sessions", async () => {
    await db.update(hostIdentitySessions).set({ status: "canceled" }).where(eq(hostIdentitySessions.userId, "kid"));
    await expect(startIdentityCheck(db, fakeStripe({ livemode: true }), { userId: "kid", returnUrl })).rejects.toThrow(/Live/);
    await expect(db.update(hostIdentitySessions).set({ livemode: true }).where(eq(hostIdentitySessions.userId, "kid"))).rejects.toThrow();
  });
});
