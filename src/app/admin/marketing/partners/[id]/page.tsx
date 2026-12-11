import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/db";
import { requireStaff } from "@/modules/auth/server";
import { getPartner, PARTNER_CATEGORIES } from "@/modules/marketing/marketing";
import { BrandLoader } from "@/components/brand-loader";
import { AdminPage, Badge, Notice } from "../../../ui";
import { partnerStatusAction } from "../../actions";
import { PartnerForm } from "../../forms";

const NEXT: Record<string, { status: string; label: string }[]> = {
  proposed: [{ status: "active", label: "Make active" }],
  active: [{ status: "paused", label: "Pause" }],
  paused: [{ status: "active", label: "Make active again" }, { status: "proposed", label: "Back to proposed" }],
};

export default function PartnerPage(props: PageProps<"/admin/marketing/partners/[id]">) {
  return (
    <AdminPage title="Partner" actions={<Link href="/admin/marketing" className="text-sm text-brand-700 underline">Back to ads and partners</Link>}>
      <Suspense fallback={<BrandLoader />}>
        <Body {...props} />
      </Suspense>
    </AdminPage>
  );
}

async function Body({ params, searchParams }: PageProps<"/admin/marketing/partners/[id]">) {
  await requireStaff("marketing");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const p = await getPartner(getDb(), id);
  if (!p) notFound();
  return (
    <>
      <Notice searchParams={await searchParams} />
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Badge tone={p.status === "active" ? "brand" : p.status === "proposed" ? "amber" : "grey"}>{p.status}</Badge>
        <span className="text-sm text-zinc-600">
          {PARTNER_CATEGORIES[p.category]} · tracked link <code className="rounded bg-zinc-100 px-1">/go/{p.slug}</code>
        </span>
        <div className="ml-auto flex gap-2">
          {NEXT[p.status]!.map((n) => (
            <form key={n.status} action={partnerStatusAction}>
              <input type="hidden" name="id" value={p.id} />
              <input type="hidden" name="status" value={n.status} />
              <button type="submit" className={n.status === "active" ? "rounded-full bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-hover" : "rounded-full border border-zinc-300 px-4 py-2 text-sm font-semibold hover:bg-zinc-50"}>
                {n.label}
              </button>
            </form>
          ))}
        </div>
      </div>
      <PartnerForm partner={p} />
    </>
  );
}
