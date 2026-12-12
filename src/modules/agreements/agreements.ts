// Offers and electronic signing (milestone 22, D-021).
// The host makes an offer from an application: start date, length and notice, with
// rent fixed at what the student applied for. Sending it freezes the full agreement
// text (with its SHA-256 hash) and records the host's signature. The student reads
// it and signs, or declines. Offers lapse after 7 days. Rooms in the host's home use
// the lodger agreement; granny flats and self-contained places a residential tenancy
// agreement for their state with an optional bond; boarding houses and student
// residences an occupancy agreement, with the organisation's own terms if it added
// them (D-075). Until a lawyer approves a template, agreements from it are marked DRAFT.
import { houseRuleLines } from "@/modules/listings/house-rules";
import { stateFromPostcode } from "@/lib/au-states";
import { needsShortStayRegistration, shortStayRule, stateAgreementNote } from "@/lib/state-rules";
import { enforce } from "@/modules/security/limits";
import { and, desc, eq, lt } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { agreements, agreementSignatures, agreementTemplates, applications, auditLog, bookings, hostPayoutAccounts, listings, profiles, users } from "@/db/schema";
import { formatAud } from "@/lib/money";
import type { Role } from "@/modules/auth/roles";
import { createBooking, paymentTerms, planFor, SHORT_STAY_MAX_WEEKS } from "@/modules/bookings/bookings";
import { isListingLive } from "@/modules/search/search";
import { render, sameName, sha256 } from "./render";
import { LODGER_V1 } from "./templates/lodger-v1";
import { OCCUPANCY_DEFAULT_TERMS, OCCUPANCY_V1 } from "./templates/occupancy-v1";
import { TENANCY_V1 } from "./templates/tenancy-v1";
import { activeOrganisationTerms } from "@/modules/hosts/organisation-terms";
import { agreementKindFor, bondClause, bondRule, maxBondCents, STATE_HELP, STATE_NAMES, type AgreementKind } from "@/lib/tenancy-rules";

export class AgreementError extends Error {}

export type Agreement = typeof agreements.$inferSelect;
export type Signature = typeof agreementSignatures.$inferSelect;
type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

const TEMPLATES: Record<string, string> = { "lodger:1": LODGER_V1, "tenancy:1": TENANCY_V1, "occupancy:1": OCCUPANCY_V1 };
const OFFER_DAYS = 7;

export const CONSENT_TEXT =
  "I have read this agreement. I agree to its terms, and I agree that typing my full name and confirming is my electronic signature.";

const longDate = (iso: string) => new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
const addDays = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const today = (now: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(now);
const isStaff = (roles: readonly Role[]) => roles.includes("staff") || roles.includes("admin");

async function fullName(db: Database | Tx, userId: string) {
  const [r] = await db.select({ name: users.name, given: profiles.givenName, family: profiles.familyName }).from(users).leftJoin(profiles, eq(profiles.userId, users.id)).where(eq(users.id, userId));
  if (!r) return null;
  const fromProfile = [r.given, r.family].filter(Boolean).join(" ");
  return { display: fromProfile || r.name, accepted: [fromProfile, r.name].filter((n) => n.length >= 2) };
}

/** The template in use for a kind of agreement, with its wording. */
export async function activeTemplate(db: Database | Tx, kind: AgreementKind = "lodger") {
  const [t] = await db
    .select()
    .from(agreementTemplates)
    .where(and(eq(agreementTemplates.kind, kind), eq(agreementTemplates.active, true)))
    .orderBy(desc(agreementTemplates.version))
    .limit(1);
  const text = t ? TEMPLATES[`${t.kind}:${t.version}`] : undefined;
  if (!t || !text) throw new AgreementError("No agreement wording is set up yet.");
  return { template: t, text };
}

/** Offers past their 7 days lapse; the application goes back to the shortlist. */
export async function expireOffers(db: Database, now = new Date()) {
  await db.transaction(async (tx) => {
    const old = await tx
      .update(agreements)
      .set({ status: "expired", closedAt: now })
      .where(and(eq(agreements.status, "offered"), lt(agreements.expiresAt, now)))
      .returning({ id: agreements.id, applicationId: agreements.applicationId });
    for (const a of old) {
      await tx.update(applications).set({ status: "shortlisted", updatedAt: now }).where(and(eq(applications.id, a.applicationId), eq(applications.status, "offered")));
      await tx.insert(auditLog).values({ actorUserId: null, action: "agreement.expired", entityType: "agreement", entityId: String(a.id) });
    }
  });
}

// ---- Host makes an offer ----

export const offerSchema = z.object({
  applicationId: z.coerce.number().int().positive(),
  startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Choose a start date." }).refine((v) => !Number.isNaN(Date.parse(v)), "Choose a real date."),
  weeks: z.coerce.number({ error: "Enter how many weeks." }).int("Whole weeks only.").min(1, "At least 1 week.").max(104, "Up to 104 weeks."),
  noticeWeeks: z.coerce.number({ error: "Enter the notice period." }).int().min(1, "At least 1 week's notice.").max(8, "Up to 8 weeks' notice."),
  // Bond (tenancy) or security deposit (occupancy), in whole dollars. Lodgers: none.
  bondDollars: z.preprocess((v) => (v === "" || v === undefined ? 0 : v), z.coerce.number({ error: "Enter the bond in dollars, or 0." }).int("Whole dollars only.").min(0).max(100_000)),
  // Tenancies: the host confirms they give the state's information statement and a condition report.
  infoGiven: z.literal("on").optional(),
  typedName: z.string().trim().min(2, "Type your full name to sign.").max(120),
  consent: z.literal("on", { error: "Tick the box to confirm you agree." }),
});
export type OfferInput = Omit<z.infer<typeof offerSchema>, "bondDollars"> & { bondDollars?: number };

export type SignMeta = { ip: string | null; userAgent: string | null };

export async function makeOffer(db: Database, hostId: string, input: OfferInput, meta: SignMeta, now = new Date()) {
  await enforce(db, "offer", hostId, (m) => new AgreementError(m), now);
  if (input.startsOn < today(now)) throw new AgreementError("Choose a start date from today on.");
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ a: applications, l: listings })
      .from(applications)
      .innerJoin(listings, eq(listings.id, applications.listingId))
      .where(eq(applications.id, input.applicationId))
      .for("update", { of: applications });
    if (!row || row.l.hostId !== hostId) throw new AgreementError("That application isn't there any more.");
    const { a, l } = row;
    if (a.status !== "submitted" && a.status !== "shortlisted") throw new AgreementError("You can only make an offer on an open application.");
    const kind = agreementKindFor(l.accommodationType ?? "room_in_home");
    const bondCents = (input.bondDollars ?? 0) * 100;
    if (kind === "lodger" && bondCents > 0) throw new AgreementError("Rooms in your home don't take a bond through StudyNest.");
    if (bondCents > maxBondCents(kind, a.weeklyPriceCents)) {
      throw new AgreementError(kind === "tenancy" ? `The bond can be up to 4 weeks' rent (${formatAud(maxBondCents(kind, a.weeklyPriceCents))}).` : `The security deposit can be up to 2 weeks' fee (${formatAud(maxBondCents(kind, a.weeklyPriceCents))}).`);
    }
    if (kind === "tenancy" && input.infoGiven !== "on") throw new AgreementError("Confirm you'll give the student the state's information for new tenants and a condition report before they sign.");
    if (!(await isListingLive(tx as unknown as Database, l.id))) throw new AgreementError("This room isn't live, so you can't make an offer on it.");
    const host = await fullName(tx, hostId);
    const student = await fullName(tx, a.studentId);
    if (!host || !student) throw new AgreementError("That application isn't there any more.");
    if (!host.accepted.some((n) => sameName(n, input.typedName))) throw new AgreementError(`Type your full name as it is on your account (${host.display}) to sign.`);
    if (!l.streetAddress || !l.suburb || !l.postcode) throw new AgreementError("Add the full address to your listing first.");
    // Tenancies and occupancy agreements are paid weekly: no more than 2 weeks in advance.
    const short = kind === "lodger" && planFor(input.weeks) === "upfront";
    if (short && !l.straNumber && needsShortStayRegistration(l.postcode)) {
      throw new AgreementError(`Stays of ${SHORT_STAY_MAX_WEEKS} weeks or less need your ${shortStayRule(l.postcode)!.label} on the listing first, or offer a longer stay.`);
    }
    const [payout] = await tx.select({ ready: hostPayoutAccounts.chargesEnabled }).from(hostPayoutAccounts).where(eq(hostPayoutAccounts.userId, hostId));
    if (!payout?.ready) throw new AgreementError("Finish setting up payouts first, so the student can pay you. Go to Payments in your host menu.");
    const { template, text } = await activeTemplate(tx, kind);
    const rule = bondRule(l.postcode);
    const orgTerms = kind === "occupancy" ? await activeOrganisationTerms(tx, hostId) : null;
    const endsOn = addDays(input.startsOn, input.weeks * 7);
    const rendered = render(text, {
      host_name: host.display,
      student_name: student.display,
      address: `${l.streetAddress}, ${l.suburb} ${stateFromPostcode(l.postcode) ?? ""} ${l.postcode}`.replace(/  +/g, " "),
      room_title: l.title ?? "Room",
      stra: !short ? "Not needed (a stay longer than 3 months)." : l.straNumber ?? "Not needed: this state has no short-stay register.",
      payment_terms: kind === "lodger" ? paymentTerms(input.weeks, a.weeklyPriceCents) : "Paid weekly in advance.",
      start_date: longDate(input.startsOn),
      end_date: longDate(endsOn),
      weeks: String(input.weeks),
      weekly_rent: formatAud(a.weeklyPriceCents),
      bills: l.billsIncluded ? "Bills (power, water and internet) are included in the rent." : "Bills are not included in the rent; the host and student will agree how they are shared.",
      other_charges: l.otherCharges?.trim() || "None.",
      bond: kind === "lodger" ? "No bond is taken under this agreement." : bondClause(kind, rule, bondCents > 0 ? formatAud(bondCents) : null),
      state_name: STATE_NAMES[rule.state],
      state_form: rule.form,
      state_help: STATE_HELP[rule.state],
      occupancy_terms: orgTerms ? `These are the provider's own terms (version ${orgTerms.version}):\n${orgTerms.body}` : OCCUPANCY_DEFAULT_TERMS,
      house_rules: houseRuleLines(l).map((r) => `- ${r}`).join("\n") || "No extra house rules were listed.",
      notice_weeks: String(input.noticeWeeks),
    });
    const note = kind === "lodger" ? stateAgreementNote(l.postcode) : null;
    const body = note ? `${rendered}\n\n${note}` : rendered;
    const hash = sha256(body);
    const [ag] = await tx
      .insert(agreements)
      .values({
        applicationId: a.id,
        listingId: l.id,
        hostId,
        studentId: a.studentId,
        templateId: template.id,
        draftTemplate: template.status !== "lawyer_approved",
        startsOn: input.startsOn,
        endsOn,
        weeklyRentCents: a.weeklyPriceCents,
        noticeWeeks: input.noticeWeeks,
        bondCents,
        body,
        bodySha256: hash,
        offeredAt: now,
        expiresAt: new Date(now.getTime() + OFFER_DAYS * 86_400_000),
        createdAt: now,
      })
      .returning();
    await tx.insert(agreementSignatures).values({
      agreementId: ag!.id,
      userId: hostId,
      role: "host",
      typedName: input.typedName,
      consentText: CONSENT_TEXT,
      bodySha256: hash,
      ipAddress: meta.ip,
      userAgent: meta.userAgent?.slice(0, 300) ?? null,
      signedAt: now,
    });
    await tx.update(applications).set({ status: "offered", updatedAt: now }).where(eq(applications.id, a.id));
    await tx.insert(auditLog).values({ actorUserId: hostId, action: "agreement.offered", entityType: "agreement", entityId: String(ag!.id), details: { applicationId: a.id, sha256: hash } });
    return { agreement: ag!, studentId: a.studentId, title: l.title ?? "a room" };
  });
}

// ---- Student signs or declines; host withdraws ----

export const signSchema = z.object({
  agreementId: z.coerce.number().int().positive(),
  typedName: z.string().trim().min(2, "Type your full name to sign.").max(120),
  consent: z.literal("on", { error: "Tick the box to confirm you agree." }),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
});

async function lockAgreement(tx: Tx, id: number) {
  const [ag] = await tx.select().from(agreements).where(eq(agreements.id, id)).for("update");
  return ag ?? null;
}

export async function signAsStudent(db: Database, studentId: string, input: z.infer<typeof signSchema>, meta: SignMeta, now = new Date()) {
  await expireOffers(db, now);
  return db.transaction(async (tx) => {
    const ag = await lockAgreement(tx, input.agreementId);
    if (!ag || ag.studentId !== studentId) throw new AgreementError("That offer isn't there any more.");
    if (ag.status === "expired") throw new AgreementError("This offer has lapsed. Message the host if you'd still like the room.");
    if (ag.status !== "offered") throw new AgreementError("This offer is closed.");
    // The words on the student's screen must be the words we stored.
    if (input.sha256 !== ag.bodySha256 || sha256(ag.body) !== ag.bodySha256) throw new AgreementError("The agreement changed while you were reading it. Please read it again.");
    const me = await fullName(tx, studentId);
    if (!me?.accepted.some((n) => sameName(n, input.typedName))) throw new AgreementError(`Type your full name as it is on your account (${me?.display ?? ""}) to sign.`);
    await tx.insert(agreementSignatures).values({
      agreementId: ag.id,
      userId: studentId,
      role: "student",
      typedName: input.typedName,
      consentText: CONSENT_TEXT,
      bodySha256: ag.bodySha256,
      ipAddress: meta.ip,
      userAgent: meta.userAgent?.slice(0, 300) ?? null,
      signedAt: now,
    });
    await tx.update(agreements).set({ status: "signed", closedAt: now }).where(eq(agreements.id, ag.id));
    await tx.update(applications).set({ status: "accepted", decidedAt: now, updatedAt: now }).where(eq(applications.id, ag.applicationId));
    const booking = await createBooking(tx, ag, now);
    await tx.insert(auditLog).values({ actorUserId: studentId, action: "agreement.signed", entityType: "agreement", entityId: String(ag.id), details: { sha256: ag.bodySha256 } });
    const [l] = await tx.select({ title: listings.title }).from(listings).where(eq(listings.id, ag.listingId));
    return { hostId: ag.hostId, agreementId: ag.id, bookingId: booking.id, title: l?.title ?? "your room" };
  });
}

export async function declineOffer(db: Database, studentId: string, id: number, now = new Date()) {
  await db.transaction(async (tx) => {
    const ag = await lockAgreement(tx, id);
    if (!ag || ag.studentId !== studentId) throw new AgreementError("That offer isn't there any more.");
    if (ag.status !== "offered") throw new AgreementError("This offer is closed.");
    await tx.update(agreements).set({ status: "declined", closedAt: now }).where(eq(agreements.id, id));
    await tx.update(applications).set({ status: "withdrawn", decidedAt: now, updatedAt: now }).where(eq(applications.id, ag.applicationId));
    await tx.insert(auditLog).values({ actorUserId: studentId, action: "agreement.declined", entityType: "agreement", entityId: String(id) });
  });
}

export async function withdrawOffer(db: Database, hostId: string, id: number, now = new Date()) {
  await db.transaction(async (tx) => {
    const ag = await lockAgreement(tx, id);
    if (!ag || ag.hostId !== hostId) throw new AgreementError("That offer isn't there any more.");
    if (ag.status !== "offered") throw new AgreementError("This offer is closed, so it can't be withdrawn.");
    await tx.update(agreements).set({ status: "withdrawn", closedAt: now }).where(eq(agreements.id, id));
    await tx.update(applications).set({ status: "shortlisted", updatedAt: now }).where(eq(applications.id, ag.applicationId));
    await tx.insert(auditLog).values({ actorUserId: hostId, action: "agreement.withdrawn", entityType: "agreement", entityId: String(id) });
  });
}

// ---- Reading ----

/** One agreement for its host, its student or staff. Null for anyone else. */
export async function getAgreement(db: Database, viewer: { id: string; roles: readonly Role[] }, id: number, now = new Date()) {
  await expireOffers(db, now);
  const [ag] = await db.select().from(agreements).where(eq(agreements.id, id));
  if (!ag) return null;
  const role = ag.hostId === viewer.id ? "host" : ag.studentId === viewer.id ? "student" : isStaff(viewer.roles) ? "staff" : null;
  if (!role) return null;
  const signatures = await db.select().from(agreementSignatures).where(eq(agreementSignatures.agreementId, id)).orderBy(agreementSignatures.signedAt);
  // Phone and email are shared once the stay has started (signed, first rent paid,
  // start date reached). Until then everything goes through StudyNest messages.
  const [b] = ag.status === "signed" ? await db.select({ status: bookings.status, startsOn: bookings.startsOn }).from(bookings).where(eq(bookings.agreementId, ag.id)) : [];
  const started = !!b && (b.status === "confirmed" || b.status === "completed") && b.startsOn <= today(now);
  const contacts =
    started || role === "staff"
      ? await db
          .select({ id: users.id, email: users.email, phone: profiles.phone })
          .from(users)
          .leftJoin(profiles, eq(profiles.userId, users.id))
          .where(eq(users.id, role === "host" ? ag.studentId : ag.hostId))
      : [];
  return { agreement: ag, signatures, role, otherContact: contacts[0] ?? null, contactsFrom: b && !started ? b.startsOn : null, intact: sha256(ag.body) === ag.bodySha256 };
}

export async function agreementForApplication(db: Database, applicationId: number, now = new Date()) {
  await expireOffers(db, now);
  const [ag] = await db.select().from(agreements).where(eq(agreements.applicationId, applicationId)).orderBy(desc(agreements.createdAt)).limit(1);
  return ag ?? null;
}

export async function listAgreementsForStaff(db: Database, limit = 50) {
  return db
    .select({ a: agreements, title: listings.title })
    .from(agreements)
    .innerJoin(listings, eq(listings.id, agreements.listingId))
    .orderBy(desc(agreements.createdAt))
    .limit(limit);
}

// ---- Admin: record a lawyer's approval of a template version ----

export const approveSchema = z.object({
  templateId: z.coerce.number().int().positive(),
  note: z.string().trim().min(5, "Say who approved it and when (for example the law firm and date).").max(500),
});

export async function approveTemplate(db: Database, admin: { id: string; roles: readonly Role[] }, input: z.infer<typeof approveSchema>, now = new Date()) {
  if (!admin.roles.includes("admin")) throw new AgreementError("Only an admin can do that.");
  await db.transaction(async (tx) => {
    const [t] = await tx.select().from(agreementTemplates).where(eq(agreementTemplates.id, input.templateId)).for("update");
    if (!t) throw new AgreementError("That template isn't there.");
    if (t.status === "lawyer_approved") throw new AgreementError("That version is already approved.");
    await tx.update(agreementTemplates).set({ status: "lawyer_approved", approvedBy: admin.id, approvedAt: now, approvalNote: input.note }).where(eq(agreementTemplates.id, t.id));
    await tx.insert(auditLog).values({ actorUserId: admin.id, action: "agreement_template.approved", entityType: "agreement_template", entityId: String(t.id), details: { kind: t.kind, version: t.version } });
  });
}

export async function listTemplates(db: Database) {
  const rows = await db.select().from(agreementTemplates).orderBy(agreementTemplates.kind, desc(agreementTemplates.version));
  return rows.map((t) => ({ ...t, text: TEMPLATES[`${t.kind}:${t.version}`] ?? null }));
}
