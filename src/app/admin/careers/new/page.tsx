import Link from "next/link";
import { Suspense } from "react";
import { requireStaff } from "@/modules/auth/server";
import { BrandLoader } from "@/components/brand-loader";
import { AdminPage, Notice } from "../../ui";
import { createJobAction } from "../actions";
import { JobForm } from "../job-form";

export default function NewJobPage({ searchParams }: PageProps<"/admin/careers/new">) {
  return (
    <AdminPage title="New job" actions={<Link href="/admin/careers" className="text-sm text-brand-700 underline">Back to careers</Link>}>
      <Suspense fallback={<BrandLoader />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </AdminPage>
  );
}

async function Body({ searchParams }: Pick<PageProps<"/admin/careers/new">, "searchParams">) {
  await requireStaff("careers");
  return (
    <>
      <Notice searchParams={await searchParams} />
      <JobForm action={createJobAction} submit="Save as draft" />
    </>
  );
}
