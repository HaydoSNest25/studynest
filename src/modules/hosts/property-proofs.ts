// Proof of the right to host (D-016). A host uploads documents that match what they
// told us in "Permission to host"; staff look at each one and record the outcome;
// the file is then deleted. We keep only the type, outcome, date and who checked.
import { enforce } from "@/modules/security/limits";
import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { auditLog, hostProfiles, propertyProofs, propertyProofType, users } from "@/db/schema";
import type { Role } from "@/modules/auth/roles";
import type { PhotoStore } from "@/modules/photos/store";
import { EDITABLE, type HostStatus } from "./onboarding";
import { isOrganisation } from "./sections";

export class ProofError extends Error {}

export type ProofType = (typeof propertyProofType.enumValues)[number];
export type Authority = "owner" | "tenant_with_consent" | "authorised_manager";
export type ProofRow = typeof propertyProofs.$inferSelect;

export const PROOF_TYPE_LABEL: Record<ProofType, string> = {
  council_rates_notice: "Council rates notice",
  title_search: "Title search (land titles office)",
  utility_bill: "Utility bill (power, gas, water or internet)",
  bank_statement: "Bank statement showing the address",
  lease: "Your residential lease",
  landlord_consent: "Landlord's or agent's written permission",
  owner_authority: "Owner's signed written authority",
  business_registration: "Organisation registration (ASIC or ABN record, or a licence or registration)",
  organisation_authority: "Letter authorising you to act for the organisation",
};

export type ProofGroup = { key: string; title: string; help: string; accepts: ProofType[] };

const OWNERSHIP: ProofGroup = {
  key: "ownership",
  title: "Proof You Own the Home",
  help: "A council rates notice or a title search in your name, for this address.",
  accepts: ["council_rates_notice", "title_search"],
};
const OWNER_RESIDENCE: ProofGroup = {
  key: "residence",
  title: "Proof You Live There",
  help: "A utility bill or bank statement from the last 3 months, in your name at this address.",
  accepts: ["utility_bill", "bank_statement"],
};
const TENANT_RESIDENCE: ProofGroup = {
  key: "residence",
  title: "Your Lease",
  help: "The current lease for this address, with your name on it.",
  accepts: ["lease"],
};
const LANDLORD: ProofGroup = {
  key: "permission",
  title: "Your Landlord's Written Permission",
  help: "A letter or email from your landlord or their agent saying you may have a student stay (sublet or lodger).",
  accepts: ["landlord_consent"],
};
const OWNER_AUTHORITY: ProofGroup = {
  key: "permission",
  title: "The Owner's Written Authority",
  help: "A letter, management agreement or power of attorney signed by the owner, letting you offer rooms at this address.",
  accepts: ["owner_authority"],
};

// Organisations (D-067): no personal photo ID. Instead, proof the organisation is real,
// proof the account holder may act for it, and proof it may let the rooms.
const ORGANISATION: ProofGroup = {
  key: "organisation",
  title: "Proof of the Organisation",
  help: "An ASIC company extract or ABN record, or the organisation's licence or registration (for example a boarding house registration).",
  accepts: ["business_registration"],
};
const ORG_AUTHORITY: ProofGroup = {
  key: "representative",
  title: "Your Authority to Act for the Organisation",
  help: "A letter on the organisation's letterhead, signed by a director, manager or officer, saying you may list rooms for it on StudyNest.",
  accepts: ["organisation_authority"],
};
const ORG_PROPERTY: ProofGroup = {
  key: "ownership",
  title: "Proof the Organisation May Let These Rooms",
  help: "A council rates notice or title search in the organisation's name, its head lease, or the owner's signed authority.",
  accepts: ["council_rates_notice", "title_search", "lease", "owner_authority"],
};

/** Which documents a host needs, from who is hosting and what they told us in "Permission to host". */
export function proofGroups(authority: Authority | null | undefined, organisation = false): ProofGroup[] {
  if (organisation) return authority ? [ORGANISATION, ORG_AUTHORITY, ORG_PROPERTY] : [];
  if (authority === "owner") return [OWNERSHIP, OWNER_RESIDENCE];
  if (authority === "tenant_with_consent") return [TENANT_RESIDENCE, LANDLORD];
  if (authority === "authorised_manager") return [OWNER_AUTHORITY];
  return [];
}

export type GroupState = "needed" | "waiting" | "accepted" | "rejected";

/**
 * Where each needed document is up to. The latest upload of an accepted type
 * decides: accepted beats waiting beats rejected (a host may upload again after a
 * rejection, and an older acceptance still counts).
 */
export function proofProgress(
  authority: Authority | null | undefined,
  rows: Pick<ProofRow, "documentType" | "status" | "reviewNote">[],
  organisation = false,
) {
  return proofGroups(authority, organisation).map((group) => {
    const mine = rows.filter((r) => group.accepts.includes(r.documentType));
    const state: GroupState = mine.some((r) => r.status === "accepted")
      ? "accepted"
      : mine.some((r) => r.status === "pending")
        ? "waiting"
        : mine.length
          ? "rejected"
          : "needed";
    const lastNote = mine.find((r) => r.status === "rejected")?.reviewNote ?? null;
    return { ...group, state, note: state === "rejected" ? lastNote : null };
  });
}

/** Enough to send for review: every needed document uploaded (waiting) or already accepted. */
export const proofsSent = (progress: ReturnType<typeof proofProgress>) =>
  progress.length > 0 && progress.every((g) => g.state === "waiting" || g.state === "accepted");
/** Enough to approve the host: every needed document accepted by staff. */
export const proofsAccepted = (progress: ReturnType<typeof proofProgress>) =>
  progress.length > 0 && progress.every((g) => g.state === "accepted");

export async function listProofs(db: Database, hostId: string) {
  return db.select().from(propertyProofs).where(eq(propertyProofs.hostId, hostId)).orderBy(desc(propertyProofs.uploadedAt), desc(propertyProofs.id));
}

export async function hostProofProgress(db: Database, hostId: string, authority: Authority | null | undefined, organisation = false) {
  return proofProgress(authority, await listProofs(db, hostId), organisation);
}

// ---- Upload ----

export const MAX_PROOF_BYTES = 4 * 1024 * 1024;
const MAX_PENDING = 6;

/** What the file really is, from its first bytes (never trust the name or browser). */
export function sniffDocument(bytes: Uint8Array): { contentType: "application/pdf" | "image/jpeg" | "image/png"; ext: string } | null {
  const b = bytes;
  if (b.length > 4 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) return { contentType: "application/pdf", ext: "pdf" };
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { contentType: "image/jpeg", ext: "jpg" };
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) {
    return { contentType: "image/png", ext: "png" };
  }
  return null;
}

export const uploadSchema = z.object({
  documentType: z.enum(propertyProofType.enumValues, { error: "Choose what the document is." }),
});

export async function uploadProof(db: Database, store: PhotoStore, hostId: string, documentType: ProofType, bytes: Uint8Array) {
  await enforce(db, "upload", hostId, (m) => new ProofError(m));
  if (bytes.length === 0) throw new ProofError("Choose a file to upload.");
  if (bytes.length > MAX_PROOF_BYTES) throw new ProofError("That file is over 4 MB. Try a photo of the page, or a smaller PDF.");
  const kind = sniffDocument(bytes);
  if (!kind) throw new ProofError("Upload a PDF, JPEG or PNG file.");
  const key = `proofs/${randomUUID()}.${kind.ext}`;
  await store.put(key, bytes, kind.contentType);
  try {
    await db.transaction(async (tx) => {
      const [h] = await tx
        .select({ status: hostProfiles.status, authority: hostProfiles.authority, kind: hostProfiles.kind })
        .from(hostProfiles)
        .where(eq(hostProfiles.userId, hostId))
        .for("update");
      if (!h) throw new ProofError("Fill in 'About you' first.");
      if (!EDITABLE.includes(h.status as HostStatus)) throw new ProofError("Your details are with our team, so documents can't be added right now.");
      if (!proofGroups(h.authority, isOrganisation(h.kind)).some((g) => g.accepts.includes(documentType))) {
        throw new ProofError("That document doesn't match your answer in 'Permission to host'.");
      }
      const pending = await tx
        .select({ id: propertyProofs.id })
        .from(propertyProofs)
        .where(and(eq(propertyProofs.hostId, hostId), eq(propertyProofs.status, "pending")));
      if (pending.length >= MAX_PENDING) throw new ProofError("Remove a document you don't need before adding another.");
      await tx.insert(propertyProofs).values({ hostId, documentType, storageKey: key, contentType: kind.contentType, sizeBytes: bytes.length });
      await tx.insert(auditLog).values({ actorUserId: hostId, action: "host.proof_uploaded", entityType: "host", entityId: hostId, details: { documentType } });
    });
  } catch (error) {
    await store.remove(key).catch(() => {});
    throw error;
  }
}

/** A host takes back a document staff haven't looked at yet (e.g. the wrong file). */
export async function removeProof(db: Database, store: PhotoStore, hostId: string, proofId: number) {
  const key = await db.transaction(async (tx) => {
    const [p] = await tx
      .select({ key: propertyProofs.storageKey, status: propertyProofs.status })
      .from(propertyProofs)
      .where(and(eq(propertyProofs.id, proofId), eq(propertyProofs.hostId, hostId)))
      .for("update");
    if (!p) throw new ProofError("That document isn't there any more.");
    if (p.status !== "pending") throw new ProofError("Our team has already checked that document.");
    const [h] = await tx.select({ status: hostProfiles.status }).from(hostProfiles).where(eq(hostProfiles.userId, hostId));
    if (!h || !EDITABLE.includes(h.status)) throw new ProofError("Your details are with our team, so documents can't be changed right now.");
    await tx.delete(propertyProofs).where(eq(propertyProofs.id, proofId));
    await tx.insert(auditLog).values({ actorUserId: hostId, action: "host.proof_removed", entityType: "host", entityId: hostId });
    return p.key;
  });
  if (key) await store.remove(key).catch(() => {});
}

// ---- Staff ----

const isStaff = (roles: readonly Role[]) => roles.includes("staff") || roles.includes("admin");

/** The stored file, for staff only, while it's waiting to be checked. */
export async function proofFileForStaff(db: Database, viewer: { id: string; roles: readonly Role[] }, proofId: number) {
  if (!isStaff(viewer.roles)) return null;
  const [p] = await db
    .select({ key: propertyProofs.storageKey, contentType: propertyProofs.contentType, hostId: propertyProofs.hostId })
    .from(propertyProofs)
    .where(eq(propertyProofs.id, proofId));
  if (!p?.key || p.hostId === viewer.id) return null;
  return { key: p.key, contentType: p.contentType };
}

export const proofReviewSchema = z
  .object({
    proofId: z.coerce.number().int().positive(),
    decision: z.enum(["accept", "reject"]),
    note: z.string().trim().max(300, "Keep the note under 300 characters.").optional().transform((v) => v || null),
  })
  .refine((v) => v.decision === "accept" || v.note, { path: ["note"], message: "Tell the host what was wrong, so they can upload the right document." });

/**
 * Staff record what they saw, and the file is deleted in the same step. The delete
 * runs inside the transaction, so if it fails nothing is recorded and staff simply
 * try again: we never end up saying a file is gone when it isn't.
 */
export async function reviewProof(
  db: Database,
  store: PhotoStore | null,
  staff: { id: string; roles: readonly Role[] },
  input: z.infer<typeof proofReviewSchema>,
  now = new Date(),
) {
  if (!isStaff(staff.roles)) throw new ProofError("Only the team can do that.");
  if (!store) throw new ProofError("File storage isn't set up on this site.");
  if (input.note && /\d{6,}/.test(input.note.replace(/\s/g, ""))) {
    throw new ProofError("Please don't copy numbers from the document into the note.");
  }
  return db.transaction(async (tx) => {
    const [p] = await tx
      .select({ key: propertyProofs.storageKey, status: propertyProofs.status, hostId: propertyProofs.hostId, documentType: propertyProofs.documentType })
      .from(propertyProofs)
      .where(eq(propertyProofs.id, input.proofId))
      .for("update");
    if (!p) throw new ProofError("That document isn't there any more.");
    if (p.hostId === staff.id) throw new ProofError("Someone else must check your own documents.");
    if (p.status !== "pending") throw new ProofError("That document has already been checked.");
    const status = input.decision === "accept" ? "accepted" : "rejected";
    await tx
      .update(propertyProofs)
      .set({ status, storageKey: null, reviewedBy: staff.id, reviewedAt: now, reviewNote: input.note, fileDeletedAt: now })
      .where(eq(propertyProofs.id, input.proofId));
    await tx.insert(auditLog).values({
      actorUserId: staff.id,
      action: `host.proof_${status}`,
      entityType: "host",
      entityId: p.hostId,
      details: { documentType: p.documentType, fileDeleted: true },
    });
    if (p.key) await store.remove(p.key);
    return { hostId: p.hostId, status };
  });
}

/** For the staff page: proofs with who checked them. */
export async function listProofsForStaff(db: Database, hostId: string) {
  return db
    .select({
      id: propertyProofs.id,
      documentType: propertyProofs.documentType,
      status: propertyProofs.status,
      hasFile: propertyProofs.storageKey,
      contentType: propertyProofs.contentType,
      sizeBytes: propertyProofs.sizeBytes,
      uploadedAt: propertyProofs.uploadedAt,
      reviewedAt: propertyProofs.reviewedAt,
      reviewNote: propertyProofs.reviewNote,
      reviewedBy: users.name,
    })
    .from(propertyProofs)
    .leftJoin(users, eq(users.id, propertyProofs.reviewedBy))
    .where(eq(propertyProofs.hostId, hostId))
    .orderBy(desc(propertyProofs.uploadedAt), desc(propertyProofs.id));
}

export async function pendingProofHosts(db: Database, hostIds: string[]) {
  if (!hostIds.length) return new Set<string>();
  const rows = await db
    .selectDistinct({ hostId: propertyProofs.hostId })
    .from(propertyProofs)
    .where(and(inArray(propertyProofs.hostId, hostIds), eq(propertyProofs.status, "pending")));
  return new Set(rows.map((r) => r.hostId));
}
