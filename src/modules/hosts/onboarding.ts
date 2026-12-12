// Host onboarding: the host fills in four sections (saved one at a time, so they
// can come back later), then submits for review. Staff check photo ID on a call,
// record that they saw it (never a copy), and approve, ask for changes or decline.
// Every step is written to the audit log in the same transaction.
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { isValidAbn, normaliseAbn } from "@/lib/abn";
import type { Database } from "@/db/client";
import {
  auditLog,
  hostAuthority,
  hostProfiles,
  hostStatus,
  identityCheckMethod,
  identityChecks,
  identityDocumentType,
  profiles,
  propertyType,
  hostKind,
  users,
} from "@/db/schema";
import { hostProofProgress, proofsAccepted, proofsSent } from "./property-proofs";

export class HostError extends Error {}

export type HostStatus = (typeof hostStatus.enumValues)[number];
export type HostProfile = typeof hostProfiles.$inferSelect;
import { identityOk } from "@/modules/identity/identity";
import { isOrganisation, SECTIONS, type Section } from "./sections";
export { isOrganisation };
export { SECTIONS, type Section };

// Hosts can edit while drafting or after staff ask for changes. Once submitted the
// answers are frozen so staff review exactly what was sent.
export const EDITABLE: HostStatus[] = ["draft", "changes_requested"];

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
async function audit(tx: Tx, actorUserId: string, action: string, hostId: string, details?: Record<string, unknown>) {
  await tx.insert(auditLog).values({ actorUserId, action, entityType: "host", entityId: hostId, details });
}

// ---- Form rules (shared by the forms and the server) ----

const text = (min: number, max: number, message: string) =>
  z.string().trim().min(min, message).max(max, `Please keep this under ${max} characters.`);
const yesNo = (message: string) =>
  z.enum(["yes", "no"], { error: message }).transform((v) => v === "yes");


export const aboutSchema = z.object({
  kind: z.enum(hostKind.enumValues, { error: "Choose who is hosting." }).default("private_host"),
  organisationName: z.string().trim().max(120, "Please keep this under 120 characters.").optional().transform((v) => v || null),
  organisationAbn: z.string().optional().transform((v) => (v ? normaliseAbn(v) : null)),
  givenName: text(1, 100, "Enter your first name."),
  familyName: text(1, 100, "Enter your last name."),
  // Australian numbers: 10 digits starting 0, or +61 followed by 9 digits.
  phone: z
    .string()
    .transform((v) => v.replace(/[\s()-]/g, ""))
    .pipe(z.string().regex(/^(0\d{9}|\+61\d{9})$/, "Enter an Australian phone number, like 0412 345 678.")),
  town: text(2, 80, "Enter your town."),
  suburb: text(2, 80, "Enter your suburb."),
  postcode: z.string().trim().regex(/^\d{4}$/, "Enter a 4-digit postcode."),
  about: text(40, 2000, "Tell students a little about you and your home (at least 40 characters)."),
}).superRefine((v, ctx) => {
  if (isOrganisation(v.kind) && (!v.organisationName || v.organisationName.length < 2)) {
    ctx.addIssue({ code: "custom", path: ["organisationName"], message: "Enter the organisation's name." });
  }
  if (isOrganisation(v.kind) && (!v.organisationAbn || !isValidAbn(v.organisationAbn))) {
    ctx.addIssue({ code: "custom", path: ["organisationAbn"], message: "Enter the organisation's 11-digit ABN." });
  }
}).transform((v) => ({
  ...v,
  organisationName: isOrganisation(v.kind) ? v.organisationName : null,
  organisationAbn: isOrganisation(v.kind) ? v.organisationAbn : null,
}));

export const homeSchema = z.object({
  propertyType: z.enum(propertyType.enumValues, { error: "Choose the type of home." }),
  adultsInHome: z.coerce.number({ error: "Enter a number." }).int().min(1, "Count yourself: at least 1.").max(20),
  childrenInHome: z.coerce.number({ error: "Enter a number." }).int().min(0).max(20),
  petsInHome: text(0, 200, "").optional().transform((v) => v || null),
  smokingInHome: yesNo("Tell us whether anyone smokes inside."),
});

export const permissionSchema = z.object({
  authority: z.enum(hostAuthority.enumValues, { error: "Choose the option that fits you." }),
  confirm: z.literal("on", { error: "Please confirm you have permission to host." }),
});

export const safetySchema = z
  .object({
    smokeAlarmsWorking: yesNo("Answer the smoke alarm question."),
    bedroomExitSafe: yesNo("Answer the bedroom exit question."),
    noKnownHazards: yesNo("Answer the hazards question."),
    insuranceChecked: yesNo("Answer the insurance question."),
    safetyNotes: text(0, 1000, "").optional().transform((v) => v || null),
  })
  .superRefine((v, ctx) => {
    // Working smoke alarms are a legal requirement in every NSW home.
    if (!v.smokeAlarmsWorking) {
      ctx.addIssue({
        code: "custom",
        path: ["smokeAlarmsWorking"],
        message: "Working smoke alarms are required by law in NSW homes. Please fit or fix them first.",
      });
    }
    if ((!v.bedroomExitSafe || !v.noKnownHazards || !v.insuranceChecked) && !v.safetyNotes) {
      ctx.addIssue({ code: "custom", path: ["safetyNotes"], message: "Tell us a bit more about any 'no' answer." });
    }
  });

export type FieldErrors = Record<string, string>;
export type SaveResult = { ok: true } | { ok: false; error: string; fieldErrors?: FieldErrors };

function fieldErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    out[key] ??= issue.message;
  }
  return out;
}

// ---- Reading ----

// `proofsReady`: the documents for "Permission to host" are uploaded (D-016).
export function completedSections(h: HostProfile | null, phone: string | null, proofsReady = true): Record<Section, boolean> {
  return {
    about: Boolean(h?.town && h.suburb && h.postcode && h.about && phone),
    home: h?.propertyType != null && h.adultsInHome != null && h.childrenInHome != null && h.smokingInHome != null,
    permission: h?.authority != null && h.authorityConfirmedAt != null && proofsReady,
    safety: h?.smokeAlarmsWorking === true && h.bedroomExitSafe != null && h.noKnownHazards != null && h.insuranceChecked != null,
  };
}

export async function getHostOnboarding(db: Database, userId: string) {
  const [row] = await db
    .select({ host: hostProfiles, givenName: profiles.givenName, familyName: profiles.familyName, phone: profiles.phone })
    .from(users)
    .leftJoin(hostProfiles, eq(hostProfiles.userId, users.id))
    .leftJoin(profiles, eq(profiles.userId, users.id))
    .where(eq(users.id, userId));
  const host = row?.host ?? null;
  const phone = row?.phone ?? null;
  const status: HostStatus = host?.status ?? "draft";
  const proofs = host ? await hostProofProgress(db, userId, host.authority, isOrganisation(host.kind)) : [];
  // Hosts approved before documents were required (D-016) aren't sent back for them.
  const proofsReady = proofsSent(proofs) || !EDITABLE.includes(status);
  const sections = completedSections(host, phone, proofsReady);
  return {
    host,
    proofs,
    personal: { givenName: row?.givenName ?? null, familyName: row?.familyName ?? null, phone },
    status,
    sections,
    editable: EDITABLE.includes(status),
    readyToSubmit: EDITABLE.includes(status) && SECTIONS.every((s) => sections[s]),
  };
}

// ---- Host actions ----

async function lockEditable(tx: Tx, userId: string) {
  // Create the row on first save; lock it so a submit can't race an edit.
  await tx.insert(hostProfiles).values({ userId }).onConflictDoNothing();
  const [row] = await tx.select({ status: hostProfiles.status }).from(hostProfiles).where(eq(hostProfiles.userId, userId)).for("update");
  if (!EDITABLE.includes(row!.status)) {
    throw new HostError("Your details are with our team for review, so they can't be changed right now.");
  }
}

export async function saveSection(db: Database, userId: string, section: Section, raw: Record<string, unknown>): Promise<SaveResult> {
  const schema = { about: aboutSchema, home: homeSchema, permission: permissionSchema, safety: safetySchema }[section];
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: "Please check the highlighted answers.", fieldErrors: fieldErrors(parsed.error) };
  }
  try {
    await db.transaction(async (tx) => {
      await lockEditable(tx, userId);
      const now = new Date();
      if (section === "about") {
        const { givenName, familyName, phone, ...rest } = parsed.data as z.infer<typeof aboutSchema>;
        await tx
          .insert(profiles)
          .values({ userId, givenName, familyName, phone })
          .onConflictDoUpdate({ target: profiles.userId, set: { givenName, familyName, phone, updatedAt: now } });
        await tx.update(hostProfiles).set({ ...rest, updatedAt: now }).where(eq(hostProfiles.userId, userId));
      } else if (section === "permission") {
        const { authority } = parsed.data as z.infer<typeof permissionSchema>;
        await tx.update(hostProfiles).set({ authority, authorityConfirmedAt: now, updatedAt: now }).where(eq(hostProfiles.userId, userId));
      } else {
        await tx.update(hostProfiles).set({ ...(parsed.data as object), updatedAt: now }).where(eq(hostProfiles.userId, userId));
      }
    });
  } catch (error) {
    if (error instanceof HostError) return { ok: false, error: error.message };
    throw error;
  }
  return { ok: true };
}

export async function submitForReview(db: Database, userId: string, now = new Date()) {
  await db.transaction(async (tx) => {
    await lockEditable(tx, userId);
    const state = await getHostOnboarding(tx as unknown as Database, userId);
    const missing = SECTIONS.filter((s) => !state.sections[s]);
    if (missing.length) throw new HostError("Please finish every section before sending your details.");
    await tx
      .update(hostProfiles)
      .set({ status: "submitted", submittedAt: now, reviewNote: null, updatedAt: now })
      .where(eq(hostProfiles.userId, userId));
    await audit(tx, userId, "host.submitted", userId);
  });
}

// ---- Staff review ----

export async function listHosts(db: Database, status?: HostStatus, photoPending = false) {
  return db
    .select({
      userId: hostProfiles.userId,
      name: users.name,
      email: users.email,
      town: hostProfiles.town,
      suburb: hostProfiles.suburb,
      status: hostProfiles.status,
      submittedAt: hostProfiles.submittedAt,
      updatedAt: hostProfiles.updatedAt,
      photoPending: sql<boolean>`(${hostProfiles.photoKey} is not null and ${hostProfiles.photoApprovedAt} is null)`,
    })
    .from(hostProfiles)
    .innerJoin(users, eq(users.id, hostProfiles.userId))
    .where(
      and(
        status ? eq(hostProfiles.status, status) : undefined,
        photoPending ? sql`${hostProfiles.photoKey} is not null and ${hostProfiles.photoApprovedAt} is null` : undefined,
      ),
    )
    // Oldest submission first, so nobody waits at the back of the queue.
    .orderBy(sql`${hostProfiles.submittedAt} asc nulls last`, desc(hostProfiles.updatedAt))
    .limit(200);
}

export async function getHostForReview(db: Database, userId: string) {
  const [row] = await db
    .select({ name: users.name, email: users.email, signedUpAt: users.createdAt })
    .from(users)
    .where(eq(users.id, userId));
  if (!row) return null;
  const onboarding = await getHostOnboarding(db, userId);
  if (!onboarding.host) return null;
  const checks = await db
    .select({
      id: identityChecks.id,
      method: identityChecks.method,
      documentType: identityChecks.documentType,
      checkedAt: identityChecks.checkedAt,
      note: identityChecks.note,
      checkedBy: users.name,
    })
    .from(identityChecks)
    .leftJoin(users, eq(users.id, identityChecks.checkedBy))
    .where(eq(identityChecks.userId, userId))
    .orderBy(desc(identityChecks.checkedAt));
  const organisation = isOrganisation(onboarding.host.kind);
  return { ...row, ...onboarding, identityChecks: checks, organisation, identityOk: organisation || (await identityOk(db, userId)) };
}

export const identityCheckSchema = z.object({
  // Staff record only checks they did themselves; Stripe Identity results are recorded automatically.
  method: z.enum(identityCheckMethod.enumValues.filter((m) => m !== "stripe_identity") as ["video_call", "in_person"], {
    error: "Choose how you checked.",
  }),
  documentType: z.enum(identityDocumentType.enumValues, { error: "Choose the type of ID you saw." }),
  nameMatches: z.literal("on", { error: "Only record a check when the name on the ID matches the account." }),
  photoMatches: z.literal("on", { error: "Only record a check when the photo matches the person you saw." }),
  // Deliberately short, and the form says not to type document numbers here.
  note: text(0, 500, "").optional().transform((v) => v || null),
});

export async function recordIdentityCheck(
  db: Database,
  input: z.infer<typeof identityCheckSchema> & { userId: string; actorId: string },
) {
  if (input.userId === input.actorId) throw new HostError("Someone else must check your own ID.");
  // A long run of digits looks like a document number. We never keep those.
  if (input.note && /\d{5,}/.test(input.note.replace(/\s/g, ""))) {
    throw new HostError("Please don't type ID numbers into the note. We never keep them.");
  }
  await db.transaction(async (tx) => {
    const [host] = await tx.select({ id: hostProfiles.userId }).from(hostProfiles).where(eq(hostProfiles.userId, input.userId));
    if (!host) throw new HostError("That host no longer exists.");
    await tx.insert(identityChecks).values({
      userId: input.userId,
      method: input.method,
      documentType: input.documentType,
      nameMatches: true,
      photoMatches: true,
      checkedBy: input.actorId,
      note: input.note,
    });
    await audit(tx, input.actorId, "host.identity_checked", input.userId, { method: input.method, documentType: input.documentType });
  });
}

export const reviewSchema = z
  .object({
    decision: z.enum(["approve", "request_changes", "decline"]),
    note: text(0, 2000, "").optional().transform((v) => v || null),
  })
  .refine((v) => v.decision === "approve" || v.note, {
    path: ["note"],
    message: "Add a note for the host explaining what to change or why.",
  });

const DECISION_STATUS = { approve: "approved", request_changes: "changes_requested", decline: "declined" } as const;

export async function reviewHost(
  db: Database,
  input: z.infer<typeof reviewSchema> & { userId: string; actorId: string },
  now = new Date(),
) {
  if (input.userId === input.actorId) throw new HostError("Someone else must review your own hosting application.");
  return db.transaction(async (tx) => {
    const [host] = await tx
      .select({ status: hostProfiles.status, email: users.email, name: users.name })
      .from(hostProfiles)
      .innerJoin(users, eq(users.id, hostProfiles.userId))
      .where(eq(hostProfiles.userId, input.userId))
      .for("update", { of: hostProfiles });
    if (!host) throw new HostError("That host no longer exists.");
    if (host.status !== "submitted") throw new HostError("Only submitted applications can be reviewed.");
    if (input.decision === "approve") {
      const [h] = await tx
        .select({ authority: hostProfiles.authority, kind: hostProfiles.kind })
        .from(hostProfiles)
        .where(eq(hostProfiles.userId, input.userId));
      const organisation = isOrganisation(h?.kind);
      // People hosting in their own name must pass Stripe's photo ID check (D-012, D-067).
      // Organisations prove themselves with their documents instead.
      if (!organisation && !(await identityOk(tx, input.userId))) {
        throw new HostError("This host needs to pass the Stripe photo ID check before approval.");
      }
      if (!proofsAccepted(await hostProofProgress(tx as unknown as Database, input.userId, h?.authority, organisation))) {
        throw new HostError(organisation ? "Check and accept the organisation's documents before approving." : "Check and accept the host's documents before approving.");
      }
    }
    const status = DECISION_STATUS[input.decision];
    await tx
      .update(hostProfiles)
      .set({ status, reviewedAt: now, reviewedBy: input.actorId, reviewNote: input.note, updatedAt: now })
      .where(eq(hostProfiles.userId, input.userId));
    await audit(tx, input.actorId, `host.${status}`, input.userId, input.note ? { note: input.note } : undefined);
    return { email: host.email, name: host.name, status, note: input.note };
  });
}
