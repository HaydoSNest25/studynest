import Link from "next/link";
import { AssignBox } from "../../../tasks/task-ui";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/db";
import { requireStaff } from "@/modules/auth/server";
import { APPLICATION_LABEL, FINAL, getApplication, type ApplicationStatus } from "@/modules/careers/careers";
import { BrandLoader } from "@/components/brand-loader";
import { AdminPage, Badge, Notice, sydney } from "../../../ui";
import { decideApplicationAction } from "../../actions";

const input = "block w-full rounded-md border border-zinc-300 bg-surface px-3 py-2 text-base outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600";

export default function ApplicationPage(props: PageProps<"/admin/careers/applications/[id]">) {
  return (
    <AdminPage title="Job application">
      <Suspense fallback={<BrandLoader />}>
        <Detail {...props} />
      </Suspense>
    </AdminPage>
  );
}

async function Detail({ params, searchParams }: PageProps<"/admin/careers/applications/[id]">) {
  const me = await requireStaff("careers");
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const found = await getApplication(getDb(), id);
  if (!found) notFound();
  const { application: a, job } = found;
  return (
    <>
      <Notice searchParams={await searchParams} />
      <Link href={`/admin/careers/${job.id}`} className="mb-4 inline-block text-sm text-brand-700 underline">Back to {job.title}</Link>
      <div className="grid max-w-5xl gap-6 lg:grid-cols-[1.3fr_1fr]">
        <section className="rounded-xl border border-zinc-200 bg-surface p-6">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <Badge tone={a.status === "new" ? "amber" : "brand"}>{APPLICATION_LABEL[a.status]}</Badge>
            <span className="text-sm text-zinc-500">#{a.id} · {sydney(a.createdAt)}</span>
          </div>
          <dl className="mb-6 grid gap-3 sm:grid-cols-2">
            <div><dt className="text-sm text-zinc-500">Name</dt><dd>{a.name}</dd></div>
            <div><dt className="text-sm text-zinc-500">Email</dt><dd className="break-all">{a.email}</dd></div>
            <div><dt className="text-sm text-zinc-500">Phone</dt><dd>{a.phone ?? "—"}</dd></div>
            <div>
              <dt className="text-sm text-zinc-500">CV</dt>
              <dd>
                {a.cvKey ? (
                  <a href={`/api/careers-cv/${a.id}`} target="_blank" rel="noopener" className="text-brand-700 underline">
                    {a.cvType === "application/pdf" ? "Open CV (PDF)" : "Download CV (Word)"}
                  </a>
                ) : (
                  <span className="text-zinc-600">Deleted after the decision</span>
                )}
              </dd>
            </div>
            {a.lastReplyAt && <div><dt className="text-sm text-zinc-500">Last reply</dt><dd>{sydney(a.lastReplyAt)}</dd></div>}
          </dl>
          <h2 className="mb-2 text-sm font-semibold text-zinc-700">Why they&apos;re interested</h2>
          <p className="whitespace-pre-wrap rounded-lg bg-zinc-50 p-4 leading-relaxed">{a.note}</p>
        </section>

        <form action={decideApplicationAction} className="space-y-4 rounded-xl border border-zinc-200 bg-surface p-6">
          <input type="hidden" name="id" value={a.id} />
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Status</span>
            <select name="status" defaultValue={a.status} className={input}>
              {(Object.keys(APPLICATION_LABEL) as ApplicationStatus[]).map((s) => (
                <option key={s} value={s}>{APPLICATION_LABEL[s]}{FINAL.includes(s) ? " (deletes the CV)" : ""}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Team note (only staff see this)</span>
            <textarea name="staffNote" rows={3} maxLength={2000} defaultValue={a.staffNote ?? ""} className={input} />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Email a reply (optional)</span>
            <span className="mb-1 block text-sm text-zinc-600">Sent from StudyNest to {a.email}. Leave blank to save without emailing.</span>
            <textarea name="reply" rows={6} maxLength={5000} className={input} placeholder={`Thanks for applying for ${job.title}...`} />
          </label>
          <button type="submit" className="rounded-full bg-brand-600 px-5 py-2.5 font-semibold text-white hover:bg-brand-hover">Save</button>
        </form>
      </div>
      <AssignBox kind="job_application" refId={String(a.id)} me={me} title={`Application: ${a.name}`} />
    </>
  );
}
