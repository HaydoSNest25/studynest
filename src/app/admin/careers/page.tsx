import Link from "next/link";
import { Suspense } from "react";
import { getDb } from "@/db";
import { requireStaff } from "@/modules/auth/server";
import { JOB_LABEL, listJobsForAdmin } from "@/modules/careers/careers";
import { BrandLoader } from "@/components/brand-loader";
import { AdminPage, Badge, Notice, sydney } from "../ui";

export default function CareersAdminPage({ searchParams }: PageProps<"/admin/careers">) {
  return (
    <AdminPage
      title="Careers"
      actions={<Link href="/admin/careers/new" className="rounded-full bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-hover">New Job</Link>}
    >
      <Suspense fallback={<BrandLoader />}>
        <Jobs searchParams={searchParams} />
      </Suspense>
    </AdminPage>
  );
}

async function Jobs({ searchParams }: Pick<PageProps<"/admin/careers">, "searchParams">) {
  await requireStaff("careers");
  const jobs = await listJobsForAdmin(getDb());
  return (
    <>
      <Notice searchParams={await searchParams} />
      <p className="mb-6 max-w-3xl text-sm text-zinc-600">
        Open jobs show on the public <Link href="/careers" className="text-brand-700 underline">Careers page</Link>. People apply with a CV through our form.
        CVs are deleted when you mark an application as not progressing or hired.
      </p>
      {jobs.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-300 p-8 text-center text-zinc-600">No jobs yet. Use New job to write your first one.</p>
      ) : (
        <ul className="space-y-3">
          {jobs.map((j) => (
            <li key={j.id} className="overflow-hidden rounded-xl border border-zinc-200 bg-surface shadow-sm transition hover:border-brand-300">
              <Link href={`/admin/careers/${j.id}`} className="flex flex-col gap-1 p-4 hover:bg-zinc-50 sm:flex-row sm:items-center sm:gap-4">
                <span className="w-24 flex-none"><Badge tone={j.status === "open" ? "brand" : j.status === "draft" ? "amber" : "grey"}>{JOB_LABEL[j.status]}</Badge></span>
                <span className="flex-1">
                  <span className="font-medium">{j.title}</span> <span className="text-zinc-500">· {j.location} · {j.workType}</span>
                </span>
                <span className="text-sm text-zinc-600">
                  {j.applications} application{j.applications === 1 ? "" : "s"}
                  {j.newApplications > 0 && <> · <span className="font-semibold text-amber-800">{j.newApplications} new</span></>}
                </span>
                <span className="text-sm text-zinc-500">Updated {sydney(j.updatedAt)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
