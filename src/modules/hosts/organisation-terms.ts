// An organisation's own occupancy terms (D-075). Boarding houses, student residences
// and universities usually have their own resident agreement; they paste its terms here
// and StudyNest puts them inside its occupancy agreement, around the key details, the
// deposit rules and electronic signing. Each save is a new version; agreements already
// sent keep the words they were sent with.
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { auditLog, hostProfiles, organisationTerms } from "@/db/schema";
import { isOrganisation } from "./sections";

export class OrganisationTermsError extends Error {}

export const termsSchema = z.object({
  body: z
    .string()
    .trim()
    .min(200, "Paste your full terms (at least 200 characters).")
    .max(40_000, "Keep your terms under 40,000 characters. Link to longer policies instead."),
});

export async function activeOrganisationTerms(db: Pick<Database, "select">, hostId: string) {
  const [t] = await db.select().from(organisationTerms).where(and(eq(organisationTerms.hostId, hostId), eq(organisationTerms.active, true)));
  return t ?? null;
}

export async function saveOrganisationTerms(db: Database, hostId: string, input: z.infer<typeof termsSchema>, now = new Date()) {
  return db.transaction(async (tx) => {
    const [p] = await tx.select({ kind: hostProfiles.kind }).from(hostProfiles).where(eq(hostProfiles.userId, hostId)).for("update");
    if (!p || !isOrganisation(p.kind)) throw new OrganisationTermsError("Only organisations can add their own terms.");
    const [last] = await tx.select({ version: organisationTerms.version }).from(organisationTerms).where(eq(organisationTerms.hostId, hostId)).orderBy(desc(organisationTerms.version)).limit(1);
    await tx.update(organisationTerms).set({ active: false }).where(and(eq(organisationTerms.hostId, hostId), eq(organisationTerms.active, true)));
    const [row] = await tx.insert(organisationTerms).values({ hostId, version: (last?.version ?? 0) + 1, body: input.body, createdAt: now }).returning();
    await tx.insert(auditLog).values({ actorUserId: hostId, action: "organisation_terms.saved", entityType: "host", entityId: hostId, details: { version: row!.version } });
    return row!;
  });
}

/** Go back to StudyNest's draft terms. */
export async function stopUsingOrganisationTerms(db: Database, hostId: string) {
  await db.transaction(async (tx) => {
    const off = await tx.update(organisationTerms).set({ active: false }).where(and(eq(organisationTerms.hostId, hostId), eq(organisationTerms.active, true))).returning({ v: organisationTerms.version });
    if (off.length) await tx.insert(auditLog).values({ actorUserId: hostId, action: "organisation_terms.removed", entityType: "host", entityId: hostId, details: { version: off[0]!.v } });
  });
}
