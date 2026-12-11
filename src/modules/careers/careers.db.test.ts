import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { auditLog, jobApplications, users } from "@/db/schema";
import type { PhotoStore } from "@/modules/photos/store";
import { resetAndMigrate } from "../../../tests/db-setup";
import { createJob, decideApplication, deleteJob, openJobBySlug, openJobs, setJobStatus, submitApplication } from "./careers";

let db: Database;
let close: () => Promise<void>;
const files = new Map<string, Uint8Array>();
const store: PhotoStore = {
  kind: "local-disk",
  put: async (k, b) => void files.set(k, b),
  get: async (k) => (files.has(k) ? { stream: new Blob([files.get(k)! as Uint8Array<ArrayBuffer>]).stream(), contentType: "application/pdf" } : null),
  remove: async (k) => void files.delete(k),
};
const pdf = new TextEncoder().encode("%PDF-1.7 my cv");
const admin = { id: "a" };
const job = {
  title: "Host partnerships coordinator",
  location: "Remote, Australia",
  workType: "Part time",
  summary: "Help homes across Australia start hosting students.",
  description: "You'll talk to hosts every day.\n\n- Friendly\n- Organised",
  closesOn: "",
};
const applicant = { name: "Sam Lee", email: "sam@example.com", phone: "", note: "I love helping people find a home near their studies.", consent: "yes" };

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  await db.insert(users).values({ id: "a", name: "Admin", email: "a@example.com", emailVerified: true });
});
afterAll(async () => close());

describe("careers", () => {
  it("only shows open jobs, and gives repeated titles their own address", async () => {
    const first = await createJob(db, admin, job);
    const second = await createJob(db, admin, job);
    expect(first.slug).toBe("host-partnerships-coordinator");
    expect(second.slug).toBe("host-partnerships-coordinator-2");
    expect(await openJobs(db)).toHaveLength(0);
    await setJobStatus(db, admin, first.id, "open");
    expect((await openJobs(db)).map((j) => j.id)).toEqual([first.id]);
    expect(await openJobBySlug(db, second.slug)).toBeNull();
  });

  it("takes an application with a CV, checks the fields, and stops repeats", async () => {
    const slug = "host-partnerships-coordinator";
    const bad = await submitApplication(db, store, slug, { ...applicant, consent: "" }, new TextEncoder().encode("hello"));
    expect(bad).toMatchObject({ ok: false, fieldErrors: { consent: expect.any(String), cv: expect.stringContaining("PDF") } });
    expect(files.size).toBe(0);

    const sent: string[] = [];
    const notifier = { to: "team@example.com", send: async (e: { subject: string }) => void sent.push(e.subject) };
    expect(await submitApplication(db, store, slug, applicant, pdf, notifier)).toEqual({ ok: true });
    expect(sent).toEqual(["New job application: Host partnerships coordinator"]);
    expect(files.size).toBe(1);
    await submitApplication(db, store, slug, applicant, pdf);
    expect(await submitApplication(db, store, slug, applicant, pdf)).toMatchObject({ ok: false, error: expect.stringContaining("already") });
    expect(await submitApplication(db, store, "host-partnerships-coordinator-2", applicant, pdf)).toMatchObject({ ok: false });
  });

  it("emails a reply, and deletes the CV once a decision is made", async () => {
    const [app] = await db.select().from(jobApplications).orderBy(jobApplications.id).limit(1);
    const emails: { to: string; text: string }[] = [];
    await decideApplication(db, store, admin, app!.id, { status: "reviewing", staffNote: "Strong", reply: "" });
    expect(files.has(app!.cvKey!)).toBe(true);

    await expect(decideApplication(db, store, admin, app!.id, { status: "declined", reply: "Thanks" })).rejects.toThrow("Email isn't set up");
    await decideApplication(db, store, admin, app!.id, { status: "declined", reply: "Thanks for applying." }, async (e) => void emails.push(e));
    expect(emails[0]).toMatchObject({ to: "sam@example.com" });
    expect(emails[0]!.text).toContain("Thanks for applying.");
    const [after] = await db.select().from(jobApplications).orderBy(jobApplications.id).limit(1);
    expect(after).toMatchObject({ status: "declined", staffNote: "Strong", cvKey: null });
    expect(after!.lastReplyAt).not.toBeNull();
    expect(files.has(app!.cvKey!)).toBe(false);
  });

  it("deleting a job removes its applications and any CVs left", async () => {
    const [j] = await openJobs(db);
    await deleteJob(db, store, admin, j!.id);
    expect(await db.select().from(jobApplications)).toHaveLength(0);
    expect(files.size).toBe(0);
    expect((await db.select().from(auditLog)).map((r) => r.action)).toContain("job.delete");
  });
});
