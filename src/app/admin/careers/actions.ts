"use server";
import { redirect } from "next/navigation";
import { z, ZodError } from "zod";
import { getDb } from "@/db";
import { requireStaff } from "@/modules/auth/server";
import { CareersError, createJob, decideApplication, deleteJob, setJobStatus, updateJob, type JobStatus } from "@/modules/careers/careers";
import { emailSender } from "@/modules/email/server";
import { photoStore } from "@/modules/photos/store";

function back(path: string, params: Record<string, string>): never {
  redirect(`${path}?${new URLSearchParams(params)}`);
}

async function run(path: string, ok: string, fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (error) {
    if (error instanceof CareersError) back(path, { error: error.message });
    if (error instanceof ZodError) back(path, { error: error.issues[0]?.message ?? "Please check the form." });
    throw error;
  }
  back(path, { ok });
}

const fields = (form: FormData) => ({
  title: String(form.get("title") ?? ""),
  location: String(form.get("location") ?? ""),
  workType: String(form.get("workType") ?? ""),
  summary: String(form.get("summary") ?? ""),
  description: String(form.get("description") ?? ""),
  closesOn: String(form.get("closesOn") ?? ""),
});

export async function createJobAction(form: FormData) {
  const me = await requireStaff("careers");
  let id = 0;
  try {
    id = (await createJob(getDb(), me, fields(form))).id;
  } catch (error) {
    if (error instanceof ZodError) back("/admin/careers/new", { error: error.issues[0]?.message ?? "Please check the form." });
    throw error;
  }
  back(`/admin/careers/${id}`, { ok: "Saved as a draft. Open it when you're ready for people to apply." });
}

const idForm = z.object({ id: z.coerce.number().int().positive() });

export async function updateJobAction(form: FormData) {
  const me = await requireStaff("careers");
  const { id } = idForm.parse({ id: form.get("id") });
  await run(`/admin/careers/${id}`, "Job saved.", () => updateJob(getDb(), me, id, fields(form)));
}

const statusForm = idForm.extend({ status: z.enum(["draft", "open", "closed"]) });
const STATUS_OK: Record<JobStatus, string> = {
  open: "Job is open and showing on the Careers page.",
  closed: "Job closed. It no longer shows on the Careers page.",
  draft: "Job moved back to draft.",
};

export async function setJobStatusAction(form: FormData) {
  const me = await requireStaff("careers");
  const { id, status } = statusForm.parse(Object.fromEntries(form));
  await run(`/admin/careers/${id}`, STATUS_OK[status], () => setJobStatus(getDb(), me, id, status));
}

export async function deleteJobAction(form: FormData) {
  const me = await requireStaff("careers");
  const { id } = idForm.parse({ id: form.get("id") });
  const store = photoStore();
  if (!store) back(`/admin/careers/${id}`, { error: "File storage isn't set up, so CVs couldn't be removed. Nothing was deleted." });
  try {
    await deleteJob(getDb(), store, me, id);
  } catch (error) {
    if (error instanceof CareersError) back("/admin/careers", { error: error.message });
    throw error;
  }
  back("/admin/careers", { ok: "Job and its applications deleted." });
}

export async function decideApplicationAction(form: FormData) {
  const me = await requireStaff("careers");
  const { id } = idForm.parse({ id: form.get("id") });
  const store = photoStore();
  const path = `/admin/careers/applications/${id}`;
  if (!store) back(path, { error: "File storage isn't set up. Nothing was changed." });
  const reply = String(form.get("reply") ?? "");
  await run(path, reply.trim() ? "Saved and reply emailed." : "Saved.", () =>
    decideApplication(
      getDb(),
      store,
      me,
      id,
      { status: form.get("status"), staffNote: String(form.get("staffNote") ?? ""), reply },
      emailSender("Job application reply not sent"),
    ),
  );
}
