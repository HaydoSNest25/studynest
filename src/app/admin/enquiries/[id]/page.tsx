import Link from "next/link";
import { AssignBox } from "../../tasks/task-ui";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/db";
import { getEnquiry, type EnquiryStatus } from "@/modules/admin/admin";
import { requireStaff } from "@/modules/auth/server";
import { updateEnquiryStatus } from "../../actions";
import { AdminPage, Badge, Notice, SmallButton, sydney } from "../../ui";
import { STATUS_LABELS, TOPIC_LABELS } from "../labels";
import { BrandLoader } from "@/components/brand-loader";

export default function EnquiryPage(props: PageProps<"/admin/enquiries/[id]">) {
  return (
    <AdminPage title="Enquiry" actions={<Link href="/admin/enquiries" className="text-sm text-brand-700 underline">Back to inbox</Link>}>
      <Suspense fallback={<BrandLoader />}>
        <Detail {...props} />
      </Suspense>
    </AdminPage>
  );
}

async function Detail({ params, searchParams }: PageProps<"/admin/enquiries/[id]">) {
  const me = await requireStaff("enquiries");
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id)) notFound();
  const e = await getEnquiry(getDb(), id);
  if (!e) notFound();
  return (
    <>
      <Notice searchParams={await searchParams} />
      <div className="max-w-3xl rounded-xl border border-zinc-200 bg-surface p-6">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Badge tone={e.status === "new" ? "amber" : e.status === "closed" ? "grey" : "brand"}>{STATUS_LABELS[e.status]}</Badge>
          <span className="text-sm text-zinc-500">#{e.id} · {sydney(e.createdAt)}</span>
        </div>
        <dl className="mb-6 grid gap-3 sm:grid-cols-2">
          <div><dt className="text-sm text-zinc-500">Name</dt><dd>{e.name}</dd></div>
          <div><dt className="text-sm text-zinc-500">About</dt><dd>{TOPIC_LABELS[e.topic]}</dd></div>
          <div>
            <dt className="text-sm text-zinc-500">Email</dt>
            <dd><a className="text-brand-700 underline" href={`mailto:${e.email}?subject=${encodeURIComponent("Your StudyNest enquiry")}`}>{e.email}</a></dd>
          </div>
          <div><dt className="text-sm text-zinc-500">Phone</dt><dd>{e.phone ?? "—"}</dd></div>
          <div><dt className="text-sm text-zinc-500">Town</dt><dd>{e.town ?? "—"}</dd></div>
        </dl>
        <p className="whitespace-pre-wrap rounded-lg bg-zinc-50 p-4 leading-relaxed">{e.message}</p>
        <div className="mt-6 flex flex-wrap gap-2">
          {(Object.keys(STATUS_LABELS) as EnquiryStatus[])
            .filter((s) => s !== e.status)
            .map((s) => (
              <form key={s} action={updateEnquiryStatus}>
                <input type="hidden" name="id" value={e.id} />
                <input type="hidden" name="status" value={s} />
                <SmallButton>Mark as {STATUS_LABELS[s].toLowerCase()}</SmallButton>
              </form>
            ))}
        </div>
      </div>
      <AssignBox kind="enquiry" refId={String(e.id)} me={me} title={`Enquiry from ${e.name}`} />
    </>
  );
}
