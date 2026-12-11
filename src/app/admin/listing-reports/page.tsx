import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/app/app-shell";
import { BrandLoader } from "@/components/brand-loader";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { openListingReports, recentClosedReports, REPORT_REASONS } from "@/modules/listing-reports/listing-reports";
import { closeReportAction } from "../marketplace-actions";
import { Badge, Notice } from "../ui";

const when = (d: Date) => new Intl.DateTimeFormat("en-AU", { dateStyle: "medium", timeStyle: "short", timeZone: "Australia/Sydney" }).format(d);
const URGENT = new Set(["unsafe", "scam", "discrimination"]);

export default function ListingReportsPage(props: PageProps<"/admin/listing-reports">) {
  return (
    <>
      <PageHeader title="Listing reports" intro="Rooms that students and other people have flagged. Safety and scam reports come first. The host is never told who reported." />
      <Suspense fallback={<BrandLoader />}>
        <List {...props} />
      </Suspense>
    </>
  );
}

async function List({ searchParams }: PageProps<"/admin/listing-reports">) {
  await requireUser({ roles: ["staff", "admin"] });
  const db = getDb();
  const [open, closed] = await Promise.all([openListingReports(db), recentClosedReports(db)]);
  return (
    <>
      <Notice searchParams={await searchParams} />
      {open.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-zinc-300 bg-surface p-8 text-center text-zinc-600">No open reports. Nice.</p>
      ) : (
        <ul className="space-y-3">
          {open.map(({ report: r, title, town, status }) => (
            <li key={r.id} className={`rounded-2xl border bg-surface p-5 shadow-sm ${URGENT.has(r.reason) ? "border-red-300" : "border-zinc-200"}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">
                    <Link href={`/admin/listings/${r.listingId}`} className="text-brand-700 hover:underline">{title ?? "Room"}</Link>
                    <span className="font-normal text-zinc-600"> · {town ?? "No town"} · listing {status}</span>
                  </p>
                  <p className="mt-1 text-sm">{URGENT.has(r.reason) ? <Badge tone="red">{REPORT_REASONS[r.reason]}</Badge> : <Badge>{REPORT_REASONS[r.reason]}</Badge>}</p>
                </div>
                <p className="text-sm text-zinc-500">{when(r.createdAt)}</p>
              </div>
              {r.details && <p className="mt-3 whitespace-pre-wrap rounded-lg bg-zinc-50 p-3 text-sm text-zinc-800">{r.details}</p>}
              <form action={closeReportAction} className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
                <input type="hidden" name="id" value={r.id} />
                <label className="block text-sm font-medium">What you did, or why it&apos;s fine
                  <input name="outcome" required maxLength={1000} className="mt-1 block w-full rounded-lg border border-zinc-300 bg-surface px-3 py-2 font-normal" />
                </label>
                <button name="status" value="actioned" className="rounded-full bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-hover">Actioned</button>
                <button name="status" value="dismissed" className="rounded-full px-4 py-2 text-sm font-semibold text-zinc-700 ring-1 ring-zinc-300 hover:bg-zinc-50">Dismiss</button>
              </form>
            </li>
          ))}
        </ul>
      )}
      {closed.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 text-lg font-bold">Recently closed</h2>
          <ul className="space-y-3 text-sm">
            {closed.map(({ report: r, title }) => (
              <li key={r.id} className="flex flex-wrap justify-between gap-2 p-4 overflow-hidden rounded-xl border border-zinc-200 bg-surface shadow-sm transition hover:border-brand-300">
                <span><strong>{title ?? "Room"}</strong> · {REPORT_REASONS[r.reason]} · <Badge tone={r.status === "actioned" ? "brand" : "grey"}>{r.status}</Badge></span>
                <span className="text-zinc-600">{r.outcome}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
