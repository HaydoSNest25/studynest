import Link from "next/link";
import { Suspense } from "react";
import { requireStaff } from "@/modules/auth/server";
import { BrandLoader } from "@/components/brand-loader";
import { AdminPage, Notice } from "../../../ui";
import { PartnerForm } from "../../forms";

export default function NewPartnerPage({ searchParams }: PageProps<"/admin/marketing/partners/new">) {
  return (
    <AdminPage title="New partner" actions={<Link href="/admin/marketing" className="text-sm text-brand-700 underline">Back to ads and partners</Link>}>
      <Suspense fallback={<BrandLoader />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </AdminPage>
  );
}

async function Body({ searchParams }: Pick<PageProps<"/admin/marketing/partners/new">, "searchParams">) {
  await requireStaff("marketing");
  return (
    <>
      <Notice searchParams={await searchParams} />
      <PartnerForm />
    </>
  );
}
