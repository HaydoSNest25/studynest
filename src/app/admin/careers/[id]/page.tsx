import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/db";
import { requireStaff } from "@/modules/auth/server";
import { APPLICATION_LABEL, getJob, isAcceptingApplications, JOB_LABEL, listApplications } from "@/modules/careers/careers";
import { BrandLoader } from "@/components/brand-loader";
import { AdminPage, Badge, Notice, SmallButton, sydney } from "../../ui";
import { deleteJobAction, setJobStatusAction, updateJobAction } from "../actions";
import { JobForm } from "../job-form";

export default function JobAdminPage(props: PageProps<"/admin/careers/[id]">) {
  return (
    <AdminPage title="Job" actions={<Link href="/admin/careers" className="text-sm text-brand-700 underline">Back to careers</Link>}>
      <Suspense fallback={<BrandLoader />}>
        <Detail {...props} />
      </Suspense>
    </AdminPage>
  );
}

async function Detail({ params, searchParams }: PageProps<"/admin/careers/[id]">) {
  await requireStaff("careers");
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const db = getDb();
  const job = await getJob(db, id);
  if (!job) notFound();
  const apps = await listApplications(db, id);
  const live = isAcceptingApplications(job);
  return (
    <>
      <Notice searchParams={await searchParams} />
      <section className="mb-8 flex flex-wrap items-center gap-3">
        <Badge tone={job.status === "open" ? "brand" : job.status === "draft" ? "amber" : "grey"}>{JOB_LABEL[job.status]}</Badge>
        {job.status === "open" && !live && <span className="text-sm text-amber-800">Past its closing date, so it isn&apos;t showing publicly.</span>}
        {live && <Link href={`/careers/${job.slug}`} className="text-sm text-brand-700 underline">View on the Careers page</Link>}
        <span className="flex-1" />
        {(["open", "closed", "draft"] as const)
          .filter((s) => s !== job.status)
          .map((s) => (
            <form key={s} action={setJobStatusAction}>
              <input type="hidden" name="id" value={job.id} />
              <input type="hidden" name="status" value={s} />
              <SmallButton>{s === "open" ? "Open for applications" : s === "closed" ? "Close" : "Move to draft"}</SmallButton>
            </form>
          ))}
      </section>

      <h2 className="mb-3 text-lg font-semibold">Applications ({apps.length})</h2>
      {apps.length === 0 ? (
        <p className="mb-10 rounded-xl border border-dashed border-zinc-300 p-6 text-center text-zinc-600">No applications yet.</p>
      ) : (
        <ul className="mb-10 space-y-2">
          {apps.map((a) => (
            <li key={a.id} className="overflow-hidden rounded-xl border border-zinc-200 bg-surface">
              <Link href={`/admin/careers/applications/${a.id}`} className="flex flex-col gap-1 p-4 hover:bg-zinc-50 sm:flex-row sm:items-center sm:gap-4">
                <span className="w-36 flex-none"><Badge tone={a.status === "new" ? "amber" : a.status === "shortlisted" || a.status === "hired" ? "brand" : "grey"}>{APPLICATION_LABEL[a.status]}</Badge></span>
                <span className="flex-1 font-medium">{a.name}</span>
                <span className="text-sm text-zinc-500">{sydney(a.createdAt)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <h2 className="mb-3 text-lg font-semibold">Edit job</h2>
      <JobForm job={job} action={updateJobAction} submit="Save changes" />

      <form action={deleteJobAction} className="mt-8 max-w-3xl rounded-xl border border-red-200 p-4">
        <input type="hidden" name="id" value={job.id} />
        <p className="mb-3 text-sm text-zinc-700">Deleting removes the job, every application for it and any CVs still held. This can&apos;t be undone.</p>
        <label className="mb-3 flex items-center gap-2 text-sm">
          <input type="checkbox" required name="confirm" /> I understand, delete this job
        </label>
        <SmallButton danger>Delete job</SmallButton>
      </form>
    </>
  );
}
