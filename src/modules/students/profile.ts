// A student's profile (milestone 18): five short sections saved one at a time, so a
// student can come back later. A complete profile is needed to apply for a room.
// Only what a host needs to decide, and what matching uses (see docs/DECISIONS.md D-017).
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { accessListSchema } from "@/modules/access/access";
import type { Database } from "@/db/client";
import { accommodationType, auditLog, campuses, dailyRhythm, homeVibe, profiles, studentProfiles, studyType, users } from "@/db/schema";

export class StudentError extends Error {}

export type StudentProfile = typeof studentProfiles.$inferSelect;
export type StudentSection = "about" | "study" | "needs" | "living" | "emergency";
export const STUDENT_SECTIONS: StudentSection[] = ["about", "study", "needs", "living", "emergency"];

const text = (min: number, max: number, message: string) =>
  z.string().trim().min(min, message).max(max, `Please keep this under ${max} characters.`);
const optionalText = (max: number) => text(0, max, "").optional().transform((v) => v || null);
const yesNo = (message: string) => z.enum(["yes", "no"], { error: message }).transform((v) => v === "yes");
const phone = (message: string) =>
  z
    .string()
    .transform((v) => v.replace(/[\s()-]/g, ""))
    .pipe(z.string().regex(/^(0\d{9}|\+61\d{9}|\+\d{8,15})$/, message));
const isoDate = (message: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, message).refine((v) => !Number.isNaN(Date.parse(v)), message);
const optionalDate = z
  .string()
  .optional()
  .transform((v) => v || null)
  .pipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date.").nullable());

// Whole dollars in the form, integer cents in the database.
const dollarsToCents = (message: string) =>
  z
    .string()
    .trim()
    .transform((v) => v.replace(/[$,\s]/g, ""))
    .pipe(z.string().regex(/^\d{2,4}$/, message))
    .transform((v) => Number(v) * 100)
    .pipe(z.number().int().min(5000, "Most rooms are at least $50 a week.").max(200000, "Enter a weekly amount up to $2,000."));

export const aboutSchema = z.object({
  givenName: text(1, 100, "Enter your first name."),
  familyName: text(1, 100, "Enter your last name."),
  phone: phone("Enter an Australian mobile, like 0412 345 678."),
  about: text(40, 2000, "Tell hosts a little about you (at least 40 characters)."),
  adult: z.literal("on", { error: "StudyNest is for students aged 18 or over for now." }),
});

export const studySchema = z
  .object({
    studyType: z.enum(studyType.enumValues, { error: "Choose what you're studying." }),
    campusId: z
      .string()
      .optional()
      .transform((v) => (v && v !== "other" ? Number(v) : null))
      .pipe(z.number().int().positive().nullable()),
    institution: optionalText(120),
    course: text(2, 120, "Enter your course or placement."),
    studyStartsOn: isoDate("Enter when your study or placement starts."),
    studyEndsOn: optionalDate,
  })
  .superRefine((v, ctx) => {
    if (!v.campusId && !v.institution) ctx.addIssue({ code: "custom", path: ["institution"], message: "Choose your campus, or type where you'll study." });
    if (v.studyEndsOn && v.studyEndsOn < v.studyStartsOn) ctx.addIssue({ code: "custom", path: ["studyEndsOn"], message: "The end date is before the start date." });
  });

export const needsSchema = z.object({
  preferredTown: text(2, 80, "Enter the town you want to live in."),
  budgetMaxCents: dollarsToCents("Enter your weekly budget in dollars, like 250."),
  moveInFrom: isoDate("Enter when you'd like to move in."),
  stayWeeks: z.coerce.number({ error: "Enter a number of weeks." }).int("Enter whole weeks.").min(1, "At least 1 week.").max(104, "Up to 104 weeks (2 years)."),
  accommodationTypes: z
    .array(z.enum(accommodationType.enumValues))
    .min(1, "Choose at least one type of place."),
  needsParking: yesNo("Tell us whether you need parking."),
  needsPrivateBathroom: yesNo("Tell us whether you need your own bathroom."),
  needsFurnished: yesNo("Tell us whether you need a furnished room."),
});

export const livingSchema = z.object({
  smokes: yesNo("Tell us whether you smoke or vape."),
  pet: optionalText(200),
  rhythm: z.enum(dailyRhythm.enumValues, { error: "Choose the one closest to you." }),
  vibe: z.enum(homeVibe.enumValues, { error: "Choose the one closest to you." }),
  accessNeeds: accessListSchema.transform((v) => (v.length ? v : null)),
  accessibilityNeeds: optionalText(500),
});

export const emergencySchema = z.object({
  emergencyName: text(2, 100, "Enter the name of someone we can call in an emergency."),
  emergencyPhone: phone("Enter their phone number."),
  emergencyRelationship: text(2, 60, "Tell us who they are to you, like Mum or partner."),
});

const SCHEMAS = { about: aboutSchema, study: studySchema, needs: needsSchema, living: livingSchema, emergency: emergencySchema } as const;

export type FieldErrors = Record<string, string>;
export type SaveResult = { ok: true } | { ok: false; error: string; fieldErrors?: FieldErrors };

function fieldErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) out[String(issue.path[0] ?? "form")] ??= issue.message;
  return out;
}

// ---- Reading ----

export function completedSections(s: StudentProfile | null, personal: { phone: string | null; givenName: string | null }): Record<StudentSection, boolean> {
  return {
    about: Boolean(s?.about && s.adultConfirmedAt && personal.phone && personal.givenName),
    study: Boolean(s?.studyType && s.course && s.studyStartsOn && (s.campusId || s.institution)),
    needs: Boolean(s?.preferredTown && s.budgetMaxCents && s.moveInFrom && s.stayWeeks && s.accommodationTypes?.length && s.needsParking != null),
    living: s?.smokes != null && s.rhythm != null && s.vibe != null,
    emergency: Boolean(s?.emergencyName && s.emergencyPhone && s.emergencyRelationship),
  };
}

export async function getStudentProfile(db: Database, userId: string) {
  const [row] = await db
    .select({ student: studentProfiles, givenName: profiles.givenName, familyName: profiles.familyName, phone: profiles.phone, campus: campuses })
    .from(users)
    .leftJoin(studentProfiles, eq(studentProfiles.userId, users.id))
    .leftJoin(profiles, eq(profiles.userId, users.id))
    .leftJoin(campuses, eq(campuses.id, studentProfiles.campusId))
    .where(eq(users.id, userId));
  const student = row?.student ?? null;
  const personal = { givenName: row?.givenName ?? null, familyName: row?.familyName ?? null, phone: row?.phone ?? null };
  const sections = completedSections(student, personal);
  return {
    student,
    personal,
    campus: row?.campus ?? null,
    sections,
    complete: STUDENT_SECTIONS.every((s) => sections[s]),
  };
}

export async function listCampuses(db: Database, onlyActive = true) {
  return db
    .select()
    .from(campuses)
    .where(onlyActive ? eq(campuses.active, true) : undefined)
    .orderBy(asc(campuses.town), asc(campuses.institution), asc(campuses.name));
}

// ---- Saving ----

export async function saveStudentSection(db: Database, userId: string, section: StudentSection, raw: Record<string, unknown>, now = new Date()): Promise<SaveResult> {
  const parsed = SCHEMAS[section].safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Please check the highlighted answers.", fieldErrors: fieldErrors(parsed.error) };
  try {
    await db.transaction(async (tx) => {
      await tx.insert(studentProfiles).values({ userId }).onConflictDoNothing();
      if (section === "about") {
        const { givenName, familyName, phone: ph, about } = parsed.data as z.infer<typeof aboutSchema>;
        await tx
          .insert(profiles)
          .values({ userId, givenName, familyName, phone: ph })
          .onConflictDoUpdate({ target: profiles.userId, set: { givenName, familyName, phone: ph, updatedAt: now } });
        await tx.update(studentProfiles).set({ about, adultConfirmedAt: now, updatedAt: now }).where(eq(studentProfiles.userId, userId));
      } else if (section === "study") {
        const data = parsed.data as z.infer<typeof studySchema>;
        if (data.campusId) {
          const [c] = await tx.select({ id: campuses.id }).from(campuses).where(and(eq(campuses.id, data.campusId), eq(campuses.active, true)));
          if (!c) throw new StudentError("That campus isn't on our list any more. Choose another or type it in.");
        }
        await tx.update(studentProfiles).set({ ...data, institution: data.campusId ? null : data.institution, updatedAt: now }).where(eq(studentProfiles.userId, userId));
      } else {
        await tx.update(studentProfiles).set({ ...(parsed.data as object), updatedAt: now }).where(eq(studentProfiles.userId, userId));
      }
      await tx.insert(auditLog).values({ actorUserId: userId, action: "student.profile_saved", entityType: "student", entityId: userId, details: { section } });
    });
  } catch (error) {
    if (error instanceof StudentError) return { ok: false, error: error.message };
    throw error;
  }
  return { ok: true };
}

// ---- Campuses (staff) ----

export const campusSchema = z.object({
  institution: text(2, 120, "Enter the institution, like Charles Sturt University."),
  name: text(2, 120, "Enter the campus name, like Wagga Wagga campus."),
  town: text(2, 80, "Enter the town."),
  address: text(5, 200, "Enter the street address, so we can place it on the map."),
});

export async function addCampus(
  db: Database,
  actorId: string,
  input: z.infer<typeof campusSchema>,
  geocode: ((address: string) => Promise<{ lat: number; lng: number } | null>) | null,
) {
  // A failed lookup still adds the campus; staff can re-add it once maps are set up.
  const point = geocode ? await geocode(`${input.address}, ${input.town} NSW, Australia`).catch(() => null) : null;
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(campuses)
      .values({ ...input, latitude: point?.lat ?? null, longitude: point?.lng ?? null, createdBy: actorId })
      .onConflictDoNothing()
      .returning({ id: campuses.id });
    if (!row) throw new StudentError("That campus is already on the list.");
    await tx.insert(auditLog).values({ actorUserId: actorId, action: "campus.added", entityType: "campus", entityId: String(row.id), details: { located: !!point } });
    return { id: row.id, located: !!point };
  });
}

export async function setCampusActive(db: Database, actorId: string, id: number, active: boolean) {
  await db.transaction(async (tx) => {
    const [row] = await tx.update(campuses).set({ active, updatedAt: new Date() }).where(eq(campuses.id, id)).returning({ id: campuses.id });
    if (!row) throw new StudentError("That campus no longer exists.");
    await tx.insert(auditLog).values({ actorUserId: actorId, action: active ? "campus.shown" : "campus.hidden", entityType: "campus", entityId: String(id) });
  });
}

/** Look a campus up on the map again (e.g. once maps are switched on). */
export async function locateCampus(db: Database, actorId: string, id: number, geocode: (address: string) => Promise<{ lat: number; lng: number } | null>) {
  const [c] = await db.select().from(campuses).where(eq(campuses.id, id));
  if (!c) throw new StudentError("That campus no longer exists.");
  const point = await geocode(`${c.address}, ${c.town} NSW, Australia`).catch(() => null);
  if (!point) throw new StudentError("Google couldn't find that address. Check it and add the campus again.");
  await db.transaction(async (tx) => {
    await tx.update(campuses).set({ latitude: point.lat, longitude: point.lng, updatedAt: new Date() }).where(eq(campuses.id, id));
    await tx.insert(auditLog).values({ actorUserId: actorId, action: "campus.located", entityType: "campus", entityId: String(id) });
  });
}
