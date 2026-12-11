import { Pagination } from "@/components/pagination";
import { paginate, pageHref } from "@/lib/paginate";
import Link from "next/link";
import { Suspense } from "react";
import { getDb } from "@/db";
import { listEnquiries, type EnquiryStatus } from "@/modules/admin/admin";
import { requireUser } from "@/modules/auth/server";
import { AdminPage, Badge, sydney, Tab } from "../ui";
import { STATUS_LABELS, TOPIC_LABELS } from "./labels";
import { BrandLoader } from "@/components/brand-loader";

export default function EnquiriesPage({ searchParams }: PageProps<"/admin/enquiries">) {
  return (
    <AdminPage title="Enquiries">
      <Suspense fallback={<BrandLoader />}>
        <Inbox searchParams={searchParams} />
      </Suspense>
    </AdminPage>
  );
}

async function Inbox({ searchParams }: Pick<PageProps<"/admin/enquiries">, "searchParams">) {
  await requireUser({ roles: ["staff", "admin"] });
  const params = await searchParams;
  const raw = params.status;
  const status = raw === "new" || raw === "in_progress" || raw === "closed" ? raw : undefined;
  const pg = paginate(await listEnquiries(getDb(), status), params.page);
  const rows = pg.rows;
  return (
    <>
      <div className="mb-4 flex gap-2">
        <Tab href="/admin/enquiries" active={!status}>All</Tab>
        {(Object.keys(STATUS_LABELS) as EnquiryStatus[]).map((s) => (
          <Tab key={s} href={`/admin/enquiries?status=${s}`} active={status === s}>{STATUS_LABELS[s]}</Tab>
        ))}
      </div>
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-300 p-8 text-center text-zinc-600">No enquiries here.</p>
      ) : (
        <ul className="space-y-3">
          {rows.map((e) => (
            <li key={e.id} className="overflow-hidden rounded-xl border border-zinc-200 bg-surface shadow-sm transition hover:border-brand-300">
              <Link href={`/admin/enquiries/${e.id}`} className="flex flex-col gap-1 p-4 hover:bg-zinc-50 sm:flex-row sm:items-center sm:gap-4">
                <span className="w-28 flex-none">
                  <Badge tone={e.status === "new" ? "amber" : e.status === "closed" ? "grey" : "brand"}>{STATUS_LABELS[e.status]}</Badge>
                </span>
                <span className="flex-1">
                  <span className="font-medium">{e.name}</span>{" "}
                  <span className="text-zinc-500">· {TOPIC_LABELS[e.topic]}{e.town ? ` · ${e.town}` : ""}</span>
                  <span className="mt-0.5 block truncate text-sm text-zinc-600">{e.message}</span>
                </span>
                <span className="flex-none text-sm text-zinc-500">{sydney(e.createdAt)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pagination page={pg.page} pages={pg.pages} href={(n) => pageHref("/admin/enquiries", params, n)} label="Enquiry pages" />
    </>
  );
}
