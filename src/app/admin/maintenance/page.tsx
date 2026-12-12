import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/app/app-shell";
import { BrandLoader } from "@/components/brand-loader";
import { Pagination } from "@/components/pagination";
import { getDb } from "@/db";
import { pageHref, paginate } from "@/lib/paginate";
import { requireStaff } from "@/modules/auth/server";
import { CATEGORY_LABEL, listForStaff, responseTimes, STATUS_LABEL, URGENCY_LABEL } from "@/modules/maintenance/maintenance";

const when = (d: Date) => new Intl.DateTimeFormat("en-AU", { dateStyle: "medium", timeZone: "Australia/Sydney" }).format(d);

export default function MaintenancePage(props: PageProps<"/admin/maintenance">) {
  return (
    <>
      <PageHeader
        title="Repairs (View Only)"
        intro="Repairs students log for their hosts. This is for accountability only: hosts arrange and pay for repairs, and StudyNest is not a property manager, so there's nothing to action here. If a pattern looks unsafe or a host never responds, raise it through Problems or the host's record."
      />
      <Suspense fallback={<BrandLoader />}>
        <List {...props} />
      </Suspense>
    </>
  );
}

async function List({ searchParams }: PageProps<"/admin/maintenance">) {
  await requireStaff("messages");
  const params = await searchParams;
  const status = params.status === "open" || params.status === "resolved" ? params.status : undefined;
  const all = await listForStaff(getDb(), { status });
  const pg = paginate(all, params.page, 25);
  const tab = (value: string | undefined, label: string) => (
    <Link
      href={value ? `/admin/maintenance?status=${value}` : "/admin/maintenance"}
      aria-current={status === value ? "page" : undefined}
      className={`rounded-full px-3 py-1 text-sm font-medium ${status === value ? "bg-brand-600 text-white" : "bg-surface text-zinc-700 ring-1 ring-zinc-200 hover:bg-zinc-50"}`}
    >
      {label}
    </Link>
  );
  return (
    <>
      <nav aria-label="Filter repairs" className="mb-4 flex gap-2">
        {tab(undefined, "All")}
        {tab("open", "Not fixed yet")}
        {tab("resolved", "Fixed")}
      </nav>
      {pg.rows.length === 0 ? (
        <p className="text-zinc-600">No repairs logged.</p>
      ) : (
        <ul className="space-y-3">
          {pg.rows.map(({ r, title, town, host, hostAccount }) => {
            const t = responseTimes(r);
            return (
              <li key={r.id} className="rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold">{CATEGORY_LABEL[r.category]}</p>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${r.urgency === "urgent" ? "bg-red-50 text-red-800 ring-1 ring-red-200" : "bg-zinc-100 text-zinc-700"}`}>{URGENCY_LABEL[r.urgency]}</span>
                  <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-semibold text-zinc-700">{STATUS_LABEL[r.status]}</span>
                </div>
                <p className="mt-1 text-sm text-zinc-600">
                  Host {host} ({hostAccount}) · <Link href={`/bookings/${r.bookingId}#repairs`} className="text-brand-700 underline">{title ?? "Room"}</Link>{town ? `, ${town}` : ""} · logged {when(r.createdAt)}
                  {" · "}
                  {t.toRespond === null ? "host hasn't responded" : `host responded in ${t.toRespond} days`}
                  {t.toFix !== null ? `, fixed in ${t.toFix} days` : ""}
                </p>
                <p className="mt-2 whitespace-pre-wrap text-zinc-800">{r.description}</p>
                {r.hostNote && <p className="mt-2 text-sm text-zinc-700"><span className="font-medium">Host note:</span> {r.hostNote}</p>}
              </li>
            );
          })}
        </ul>
      )}
      <Pagination page={pg.page} pages={pg.pages} href={(n) => pageHref("/admin/maintenance", params, n)} label="Repair pages" />
    </>
  );
}
