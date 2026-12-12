// Applying for a room (milestone 21, D-020). A student with a complete profile and
// a current student check applies with dates and a short note. The host sees the
// student's profile, the "Student verified" badge and an affordability badge, never
// documents, income amounts, phone, email or emergency contact. Applications open a
// conversation with the host (contact details hidden until a stay is agreed).
import { enforce } from "@/modules/security/limits";
import { getGender, householdBlocker } from "@/modules/accounts/gender";
import { and, count, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { applications, auditLog, campuses, listings, profiles, studentProfiles, users } from "@/db/schema";
import { currentAssessment, rentBadge } from "@/modules/affordability/affordability";
import type { Viewer } from "@/modules/messaging/messaging";
import { screenMessage } from "@/modules/messaging/contact-details";
import { RENT_BIDDING_REFUSAL } from "@/modules/messaging/messaging";
import { getLiveListing } from "@/modules/search/search";
import { getStudentProfile } from "@/modules/students/profile";
import { verifiedStudents } from "@/modules/students/verification";
import { identityOk } from "@/modules/identity/identity";

export class ApplicationError extends Error {}

export type Application = typeof applications.$inferSelect;
export type ApplicationStatus = Application["status"];
// Open: the student can't apply again for the same room. Offered still counts as open.
export const OPEN: ApplicationStatus[] = ["submitted", "shortlisted", "offered"];
/** Before an offer: the student can withdraw and the host can shortlist or decline. */
export const UNDECIDED: ApplicationStatus[] = ["submitted", "shortlisted"];
const MAX_OPEN = 10;

export const STATUS_LABEL: Record<ApplicationStatus, string> = {
  submitted: "Sent to the host",
  shortlisted: "Shortlisted by the host",
  declined: "Not this time",
  withdrawn: "Withdrawn",
  offered: "Offer waiting for the student to sign",
  accepted: "Agreement signed",
};

const today = (now: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(now);

export const applySchema = z.object({
  listingId: z.coerce.number().int().positive(),
  moveInOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Choose the date you'd like to move in." }).refine((v) => !Number.isNaN(Date.parse(v)), "Choose a real date."),
  weeks: z.coerce.number({ error: "Enter how many weeks." }).int("Whole weeks only.").min(1, "At least 1 week.").max(104, "Up to 104 weeks."),
  message: z.string().trim().min(20, "Write a short note to the host (at least 20 characters).").max(2000, "Keep the note under 2,000 characters."),
});
export type ApplyInput = z.infer<typeof applySchema>;

const addDays = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** Everything that stops a student applying, in plain words (empty when they can). */
export async function applyBlockers(db: Database, studentId: string, now = new Date(), opts: { photoId?: boolean } = {}) {
  const blockers: { text: string; href: string }[] = [];
  const profile = await getStudentProfile(db, studentId);
  if (!profile.complete) blockers.push({ text: "Finish your profile", href: "/student" });
  if (!(await verifiedStudents(db, [studentId], now)).has(studentId)) blockers.push({ text: "Show you're a student", href: "/student/verify" });
  // Photo ID once, before the first application, paid by StudyNest (D-068).
  if (opts.photoId && !(await identityOk(db, studentId))) blockers.push({ text: "Verify your photo ID", href: "/student/identity" });
  return blockers;
}

/** Creates the application. The caller then opens the conversation and links it. */
export async function applyForRoom(db: Database, student: Viewer, input: ApplyInput, now = new Date(), opts: { photoId?: boolean } = {}) {
  await enforce(db, "application", student.id, (m) => new ApplicationError(m), now);
  if (!student.roles.includes("student")) throw new ApplicationError("Only student accounts can apply for rooms.");
  const room = await getLiveListing(db, input.listingId);
  if (!room) throw new ApplicationError("That room isn't available any more.");
  const l = room.listing;
  if (l.hostId === student.id) throw new ApplicationError("That's your own room.");
  const householdNo = householdBlocker(room.household, (await getGender(db, student.id)).gender);
  if (householdNo) throw new ApplicationError(householdNo);
  const blockers = await applyBlockers(db, student.id, now, opts);
  if (blockers.length) throw new ApplicationError(`Before you apply: ${blockers.map((b) => b.text.toLowerCase()).join(" and ")}.`);
  if (input.moveInOn < today(now)) throw new ApplicationError("Choose a move-in date from today on.");
  if (l.availableFrom && input.moveInOn < addDays(l.availableFrom, -14)) throw new ApplicationError(`This room is available from ${l.availableFrom}.`);
  if (l.availableTo && addDays(input.moveInOn, input.weeks * 7) > addDays(l.availableTo, 14)) throw new ApplicationError(`This room is only available until ${l.availableTo}.`);
  if (l.minWeeks && input.weeks < l.minWeeks) throw new ApplicationError(`The shortest stay here is ${l.minWeeks} weeks.`);
  if (l.maxWeeks && input.weeks > l.maxWeeks) throw new ApplicationError(`The longest stay here is ${l.maxWeeks} weeks.`);
  const price = l.weeklyPriceCents;
  if (!price) throw new ApplicationError("That room isn't available any more.");
  // Rent is always the listed price (stored on the application); offers of more are refused.
  const screened = screenMessage(input.message);
  if (screened.rentBidding) throw new ApplicationError(RENT_BIDDING_REFUSAL);
  const { text } = screened;
  return db.transaction(async (tx) => {
    const [{ open }] = await tx
      .select({ open: count() })
      .from(applications)
      .where(and(eq(applications.studentId, student.id), inArray(applications.status, OPEN)));
    if (open! >= MAX_OPEN) throw new ApplicationError(`You have ${MAX_OPEN} applications open. Withdraw one before applying for another.`);
    const [dupe] = await tx
      .select({ id: applications.id })
      .from(applications)
      .where(and(eq(applications.listingId, l.id), eq(applications.studentId, student.id), inArray(applications.status, OPEN)));
    if (dupe) throw new ApplicationError("You've already applied for this room.");
    const [a] = await tx
      .insert(applications)
      .values({ listingId: l.id, studentId: student.id, moveInOn: input.moveInOn, weeks: input.weeks, message: text, weeklyPriceCents: price, createdAt: now, updatedAt: now })
      .returning();
    await tx.insert(auditLog).values({ actorUserId: student.id, action: "application.submitted", entityType: "application", entityId: String(a!.id), details: { listingId: l.id } });
    return { application: a!, hostId: l.hostId, title: l.title ?? "a room" };
  });
}

export async function linkConversation(db: Database, applicationId: number, conversationId: number) {
  await db.update(applications).set({ conversationId }).where(eq(applications.id, applicationId));
}

export async function withdrawApplication(db: Database, studentId: string, id: number, now = new Date()) {
  await db.transaction(async (tx) => {
    const [a] = await tx.select().from(applications).where(and(eq(applications.id, id), eq(applications.studentId, studentId))).for("update");
    if (!a) throw new ApplicationError("That application isn't there any more.");
    if (a.status === "offered") throw new ApplicationError("The host has made you an offer. Open it to accept or decline.");
    if (!UNDECIDED.includes(a.status)) throw new ApplicationError("That application is already closed.");
    await tx.update(applications).set({ status: "withdrawn", decidedAt: now, updatedAt: now }).where(eq(applications.id, id));
    await tx.insert(auditLog).values({ actorUserId: studentId, action: "application.withdrawn", entityType: "application", entityId: String(id) });
  });
}

export const decisionSchema = z
  .object({
    applicationId: z.coerce.number().int().positive(),
    decision: z.enum(["shortlist", "decline"]),
    reason: z.string().trim().max(300, "Keep it under 300 characters.").optional().transform((v) => v || null),
  });

/** The host shortlists or declines. A decline reason is optional and is shown to the student. */
export async function decideApplication(db: Database, hostId: string, input: z.infer<typeof decisionSchema>, now = new Date()) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ a: applications, hostId: listings.hostId, title: listings.title })
      .from(applications)
      .innerJoin(listings, eq(listings.id, applications.listingId))
      .where(eq(applications.id, input.applicationId))
      .for("update", { of: applications });
    if (!row || row.hostId !== hostId) throw new ApplicationError("That application isn't there any more.");
    const a = row.a;
    if (a.status === "offered") throw new ApplicationError("You've made an offer. Withdraw the offer first.");
    if (!UNDECIDED.includes(a.status)) throw new ApplicationError("That application is already closed.");
    if (input.decision === "shortlist" && a.status === "shortlisted") return { studentId: a.studentId, title: row.title, status: a.status };
    const status = input.decision === "shortlist" ? "shortlisted" : "declined";
    const reason = input.decision === "decline" && input.reason ? screenMessage(input.reason).text : null;
    await tx
      .update(applications)
      .set({ status, declineReason: reason, decidedAt: status === "declined" ? now : null, updatedAt: now })
      .where(eq(applications.id, a.id));
    await tx.insert(auditLog).values({ actorUserId: hostId, action: `application.${status}`, entityType: "application", entityId: String(a.id) });
    return { studentId: a.studentId, title: row.title, status };
  });
}

// ---- Reading ----

export async function listForStudent(db: Database, studentId: string) {
  return db
    .select({ a: applications, title: listings.title, suburb: listings.suburb, town: listings.town })
    .from(applications)
    .innerJoin(listings, eq(listings.id, applications.listingId))
    .where(eq(applications.studentId, studentId))
    .orderBy(desc(applications.createdAt), desc(applications.id));
}

export async function openApplicationFor(db: Database, studentId: string, listingId: number): Promise<Application | null> {
  const [a] = await db
    .select()
    .from(applications)
    .where(and(eq(applications.studentId, studentId), eq(applications.listingId, listingId), inArray(applications.status, OPEN)));
  return a ?? null;
}

/** A host's applications with the badges they may see. */
export async function listForHost(db: Database, hostId: string, now = new Date()) {
  const rows = await db
    .select({ a: applications, title: listings.title, givenName: profiles.givenName, name: users.name })
    .from(applications)
    .innerJoin(listings, eq(listings.id, applications.listingId))
    .innerJoin(users, eq(users.id, applications.studentId))
    .leftJoin(profiles, eq(profiles.userId, applications.studentId))
    .where(eq(listings.hostId, hostId))
    .orderBy(desc(applications.createdAt), desc(applications.id));
  const verified = await verifiedStudents(db, [...new Set(rows.map((r) => r.a.studentId))], now);
  return Promise.all(
    rows.map(async (r) => ({
      application: r.a,
      title: r.title ?? "Room",
      studentName: r.givenName ?? r.name.split(" ")[0] ?? "Student",
      verified: verified.has(r.a.studentId),
      rent: rentBadge(await currentAssessment(db, r.a.studentId, now), r.a.weeklyPriceCents, r.a.weeks),
    })),
  );
}

/** One application for its host: only what a host may see about the student. */
export async function applicationForHost(db: Database, hostId: string, id: number, now = new Date()) {
  const [row] = await db
    .select({ a: applications, title: listings.title, hostId: listings.hostId, type: listings.accommodationType })
    .from(applications)
    .innerJoin(listings, eq(listings.id, applications.listingId))
    .where(eq(applications.id, id));
  if (!row || row.hostId !== hostId) return null;
  const a = row.a;
  const [s] = await db
    .select({ p: studentProfiles, givenName: profiles.givenName, pronouns: profiles.pronouns, campus: campuses })
    .from(studentProfiles)
    .leftJoin(profiles, eq(profiles.userId, studentProfiles.userId))
    .leftJoin(campuses, eq(campuses.id, studentProfiles.campusId))
    .where(eq(studentProfiles.userId, a.studentId));
  const verified = (await verifiedStudents(db, [a.studentId], now)).has(a.studentId);
  const rent = rentBadge(await currentAssessment(db, a.studentId, now), a.weeklyPriceCents, a.weeks);
  const p = s?.p;
  return {
    application: a,
    title: row.title ?? "Room",
    accommodationType: row.type,
    verified,
    rent,
    student: {
      firstName: s?.givenName ?? "Student",
      pronouns: s?.pronouns ?? null,
      about: p?.about ?? null,
      studyType: p?.studyType ?? null,
      course: p?.course ?? null,
      where: s?.campus ? `${s.campus.institution}, ${s.campus.name}` : p?.institution ?? null,
      studyStartsOn: p?.studyStartsOn ?? null,
      studyEndsOn: p?.studyEndsOn ?? null,
      smokes: p?.smokes ?? null,
      pet: p?.pet ?? null,
      rhythm: p?.rhythm ?? null,
      vibe: p?.vibe ?? null,
      accessNeeds: p?.accessNeeds ?? [],
    },
  };
}
