// Careers (D-054): jobs written by the team in Admin > Careers, shown on /careers while
// open, and applications sent through our own form. A CV is kept privately (same store
// as other private files) only while the application is open: it is deleted when the
// application is declined or someone is hired, and the record keeps no copy.
import { and, asc, count, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { auditLog, jobApplicationStatus, jobApplications, jobPosts, jobStatus } from "@/db/schema";
import type { Email, SendEmail } from "@/modules/email/send-email";
import { escapeHtml } from "@/modules/email/templates";
import type { PhotoStore } from "@/modules/photos/store";

export class CareersError extends Error {}

export type JobStatus = (typeof jobStatus.enumValues)[number];
export type ApplicationStatus = (typeof jobApplicationStatus.enumValues)[number];
export type JobPost = typeof jobPosts.$inferSelect;
export type JobApplication = typeof jobApplications.$inferSelect;

export const WORK_TYPES = ["Full time", "Part time", "Casual", "Contract", "Internship", "Volunteer"] as const;
export const APPLICATION_LABEL: Record<ApplicationStatus, string> = {
  new: "New",
  reviewing: "Reviewing",
  shortlisted: "Shortlisted",
  declined: "Not progressing",
  hired: "Hired",
};
export const JOB_LABEL: Record<JobStatus, string> = { draft: "Draft", open: "Open", closed: "Closed" };
/** Decisions that end an application: the CV is deleted at this point. */
export const FINAL: readonly ApplicationStatus[] = ["declined", "hired"];

export const MAX_CV_BYTES = 4 * 1024 * 1024;
const MAX_PER_EMAIL_PER_JOB = 2;

type Who = { id: string };

const text = (label: string, max: number, min = 1) =>
  z.string().trim().min(min, `Please add ${label}.`).max(max, `Please keep ${label} under ${max.toLocaleString("en-AU")} characters.`);

export const jobSchema = z.object({
  title: text("a job title", 120),
  location: text("a location", 120),
  workType: z.enum(WORK_TYPES, { error: "Choose the type of work." }),
  summary: text("a short summary", 300),
  description: text("a description", 10000, 20),
  closesOn: z
    .string()
    .trim()
    .optional()
    .transform((v) => v || null)
    .pipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a real date.").nullable()),
});
export type JobInput = z.input<typeof jobSchema>;

export function slugify(title: string) {
  return (
    title
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "job"
  );
}

/** Today's date in Sydney as YYYY-MM-DD, for "closes on" checks. */
export function sydneyDate(now: Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Open and not past its closing date. */
export function isAcceptingApplications(job: Pick<JobPost, "status" | "closesOn">, now = new Date()) {
  return job.status === "open" && (!job.closesOn || job.closesOn >= sydneyDate(now));
}

// ---- Admin: jobs ----

export async function createJob(db: Database, who: Who, raw: unknown, now = new Date()) {
  const input = jobSchema.parse(raw);
  const base = slugify(input.title);
  return db.transaction(async (tx) => {
    const taken = await tx
      .select({ slug: jobPosts.slug })
      .from(jobPosts)
      .where(sql`${jobPosts.slug} = ${base} or ${jobPosts.slug} like ${base + "-%"}`);
    const used = new Set(taken.map((t) => t.slug));
    let slug = base;
    for (let n = 2; used.has(slug); n++) slug = `${base}-${n}`;
    const [job] = await tx.insert(jobPosts).values({ ...input, slug, createdBy: who.id, createdAt: now, updatedAt: now }).returning();
    await tx.insert(auditLog).values({ actorUserId: who.id, action: "job.create", entityType: "job_post", entityId: String(job!.id), details: { title: input.title } });
    return job!;
  });
}

export async function updateJob(db: Database, who: Who, id: number, raw: unknown, now = new Date()) {
  const input = jobSchema.parse(raw);
  const [job] = await db.update(jobPosts).set({ ...input, updatedAt: now }).where(eq(jobPosts.id, id)).returning();
  if (!job) throw new CareersError("That job no longer exists.");
  await db.insert(auditLog).values({ actorUserId: who.id, action: "job.update", entityType: "job_post", entityId: String(id) });
  return job;
}

export async function setJobStatus(db: Database, who: Who, id: number, status: JobStatus, now = new Date()) {
  if (!jobStatus.enumValues.includes(status)) throw new CareersError("Unknown status.");
  const [job] = await db.update(jobPosts).set({ status, updatedAt: now }).where(eq(jobPosts.id, id)).returning();
  if (!job) throw new CareersError("That job no longer exists.");
  await db.insert(auditLog).values({ actorUserId: who.id, action: `job.${status}`, entityType: "job_post", entityId: String(id) });
  return job;
}

/** Deletes a job and every application for it, including any CVs still held. */
export async function deleteJob(db: Database, store: PhotoStore, who: Who, id: number) {
  const keys = await db.select({ key: jobApplications.cvKey }).from(jobApplications).where(eq(jobApplications.jobId, id));
  const [gone] = await db.delete(jobPosts).where(eq(jobPosts.id, id)).returning({ title: jobPosts.title });
  if (!gone) throw new CareersError("That job no longer exists.");
  await db.insert(auditLog).values({ actorUserId: who.id, action: "job.delete", entityType: "job_post", entityId: String(id), details: { title: gone.title } });
  for (const { key } of keys) if (key) await store.remove(key).catch(() => {});
}

export async function listJobsForAdmin(db: Database) {
  const jobs = await db.select().from(jobPosts).orderBy(asc(sql`case ${jobPosts.status} when 'open' then 0 when 'draft' then 1 else 2 end`), desc(jobPosts.updatedAt));
  if (jobs.length === 0) return [];
  const counts = await db
    .select({ jobId: jobApplications.jobId, total: count(), fresh: sql<number>`(count(*) filter (where ${jobApplications.status} = 'new'))::int` })
    .from(jobApplications)
    .where(inArray(jobApplications.jobId, jobs.map((j) => j.id)))
    .groupBy(jobApplications.jobId);
  const by = new Map(counts.map((c) => [c.jobId, c]));
  return jobs.map((j) => ({ ...j, applications: by.get(j.id)?.total ?? 0, newApplications: by.get(j.id)?.fresh ?? 0 }));
}

export async function getJob(db: Database, id: number) {
  const [job] = await db.select().from(jobPosts).where(eq(jobPosts.id, id));
  return job ?? null;
}

export async function newApplicationCount(db: Database) {
  const [row] = await db.select({ n: count() }).from(jobApplications).where(eq(jobApplications.status, "new"));
  return row?.n ?? 0;
}

// ---- Public ----

export async function openJobs(db: Database, now = new Date()) {
  const jobs = await db.select().from(jobPosts).where(eq(jobPosts.status, "open")).orderBy(desc(jobPosts.createdAt));
  return jobs.filter((j) => isAcceptingApplications(j, now));
}

export async function openJobBySlug(db: Database, slug: string, now = new Date()) {
  const [job] = await db.select().from(jobPosts).where(eq(jobPosts.slug, slug));
  return job && isAcceptingApplications(job, now) ? job : null;
}

// ---- Applications ----

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || null);

export const applicationSchema = z.object({
  name: text("your name", 200),
  email: z.email("Please enter a valid email address.").max(320),
  phone: optional(30).pipe(z.string().regex(/^[0-9 +()-]*$/, "Use digits, spaces and + only.").nullable()),
  note: text("a short note about why you're interested", 5000, 20),
  consent: z.literal("yes", { error: "Please confirm you agree to us keeping your application." }),
});
export type ApplicationInput = z.input<typeof applicationSchema>;
export type ApplyResult = { ok: true } | { ok: false; error: string; fieldErrors?: Partial<Record<keyof ApplicationInput | "cv", string>> };

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** What a CV file really is, from its bytes: PDF or Word (.docx) only. */
export function sniffCv(bytes: Uint8Array): { contentType: string; ext: string } | null {
  const b = bytes;
  if (b.length > 4 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) return { contentType: "application/pdf", ext: "pdf" };
  if (b.length > 30 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04) {
    // A .docx is a zip whose parts live under "word/". Look for that name near the start.
    const head = new TextDecoder("latin1").decode(b.subarray(0, Math.min(b.length, 64 * 1024)));
    if (head.includes("word/") || head.includes("[Content_Types].xml")) return { contentType: DOCX, ext: "docx" };
  }
  return null;
}

export async function submitApplication(
  db: Database,
  store: PhotoStore,
  slug: string,
  raw: unknown,
  cv: Uint8Array | null,
  notifier?: { to: string; send: SendEmail },
  now = new Date(),
): Promise<ApplyResult> {
  const job = await openJobBySlug(db, slug, now);
  if (!job) return { ok: false, error: "This job is no longer taking applications." };
  const parsed = applicationSchema.safeParse(raw);
  const fieldErrors: Record<string, string> = {};
  if (!parsed.success) for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
  let kind: ReturnType<typeof sniffCv> = null;
  if (!cv || cv.length === 0) fieldErrors.cv = "Please attach your CV or résumé.";
  else if (cv.length > MAX_CV_BYTES) fieldErrors.cv = "That file is over 4 MB. Please send a smaller PDF.";
  else if (!(kind = sniffCv(cv))) fieldErrors.cv = "Please send your CV as a PDF or Word (.docx) file.";
  if (!parsed.success || Object.keys(fieldErrors).length) return { ok: false, error: "Please check the highlighted fields.", fieldErrors };
  const input = parsed.data;

  const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const [{ n } = { n: 0 }] = await db
    .select({ n: count() })
    .from(jobApplications)
    .where(and(eq(jobApplications.jobId, job.id), sql`lower(${jobApplications.email}) = lower(${input.email})`, gte(jobApplications.createdAt, dayAgo)));
  if (n >= MAX_PER_EMAIL_PER_JOB) return { ok: false, error: "We already have your application for this job. We'll be in touch by email." };

  const key = `careers/${job.id}/${crypto.randomUUID()}.${kind!.ext}`;
  await store.put(key, cv!, kind!.contentType);
  let id: number;
  try {
    const [row] = await db
      .insert(jobApplications)
      .values({ jobId: job.id, name: input.name, email: input.email, phone: input.phone, note: input.note, cvKey: key, cvType: kind!.contentType, createdAt: now, updatedAt: now })
      .returning({ id: jobApplications.id });
    id = row!.id;
  } catch (error) {
    await store.remove(key).catch(() => {});
    throw error;
  }
  if (notifier) {
    await notifier
      .send({
        to: notifier.to,
        subject: `New job application: ${job.title}`,
        text: `${input.name} applied for ${job.title}. Review it in Admin > Careers (application #${id}).`,
        html: `<p>${escapeHtml(input.name)} applied for <strong>${escapeHtml(job.title)}</strong>.</p><p>Review it in Admin &gt; Careers (application #${id}).</p>`,
      })
      .catch((error) => console.error("Job application notification failed:", error instanceof Error ? error.message : "unknown"));
  }
  return { ok: true };
}

export async function listApplications(db: Database, jobId: number) {
  return db.select().from(jobApplications).where(eq(jobApplications.jobId, jobId)).orderBy(asc(sql`case ${jobApplications.status} when 'new' then 0 when 'reviewing' then 1 when 'shortlisted' then 2 else 3 end`), desc(jobApplications.createdAt));
}

export async function getApplication(db: Database, id: number) {
  const [row] = await db
    .select({ application: jobApplications, job: { id: jobPosts.id, title: jobPosts.title } })
    .from(jobApplications)
    .innerJoin(jobPosts, eq(jobPosts.id, jobApplications.jobId))
    .where(eq(jobApplications.id, id));
  return row ?? null;
}

export const decisionSchema = z.object({
  status: z.enum(jobApplicationStatus.enumValues, { error: "Choose a status." }),
  staffNote: optional(2000),
  reply: optional(5000),
});

/**
 * Moves an application on, optionally emailing the applicant. Final decisions delete
 * the CV file. The reply is sent before anything is saved, so a failed email doesn't
 * leave the record saying we replied.
 */
export async function decideApplication(
  db: Database,
  store: PhotoStore,
  who: Who,
  id: number,
  raw: unknown,
  send?: SendEmail,
  now = new Date(),
) {
  const input = decisionSchema.parse(raw);
  const found = await getApplication(db, id);
  if (!found) throw new CareersError("That application no longer exists.");
  const { application: a, job } = found;
  if (input.reply) {
    if (!send) throw new CareersError("Email isn't set up, so the reply wasn't sent. Nothing was changed.");
    await send(replyEmail(a.email, a.name, job.title, input.reply));
  }
  const final = FINAL.includes(input.status);
  await db
    .update(jobApplications)
    .set({
      status: input.status,
      staffNote: input.staffNote ?? a.staffNote,
      updatedAt: now,
      ...(input.reply ? { lastReplyAt: now } : {}),
      ...(final ? { cvKey: null, cvType: null } : {}),
    })
    .where(eq(jobApplications.id, id));
  await db.insert(auditLog).values({
    actorUserId: who.id,
    action: "job_application.update",
    entityType: "job_application",
    entityId: String(id),
    details: { status: input.status, replied: !!input.reply, cvDeleted: final && !!a.cvKey },
  });
  if (final && a.cvKey) await store.remove(a.cvKey).catch(() => {});
}

export function replyEmail(to: string, name: string, jobTitle: string, message: string): Email {
  return {
    to,
    subject: `Your application for ${jobTitle} at StudyNest`,
    text: `Hi ${name},\n\n${message}\n\nThe StudyNest team`,
    html: `<p>Hi ${escapeHtml(name)},</p><p style="white-space:pre-wrap">${escapeHtml(message)}</p><p>The StudyNest team</p>`,
  };
}

/** The CV file for staff to read, or null once deleted. */
export async function cvFile(db: Database, store: PhotoStore, id: number) {
  const [row] = await db.select({ key: jobApplications.cvKey }).from(jobApplications).where(eq(jobApplications.id, id));
  if (!row?.key) return null;
  const file = await store.get(row.key);
  return file && file !== "not-modified" ? file : null;
}
