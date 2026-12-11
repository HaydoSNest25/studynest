import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/app/app-shell";
import { Alert } from "@/components/form";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { ISSUE_LABEL, listIssuesForStaff } from "@/modules/stays/stays";
import { resolveIssueAction } from "./actions";
import { BrandLoader } from "@/components/brand-loader";

const when = (d: Date) => new Intl.DateTimeFormat("en-AU", { dateStyle: "medium", timeStyle: "short", timeZone: "Australia/Sydney" }).format(d);

export default function ProblemsPage(props: PageProps<"/admin/problems">) {
  return (
    <>
      <PageHeader title="Problems" intro="Problems hosts and students report on a booking. Safety first: if someone may be in danger, call them and, if needed, 000. Refunds are arranged with the host in their own Stripe account." />
      <Suspense fallback={<BrandLoader />}>
        <List {...props} />
      </Suspense>
    </>
  );
}

async function List({ searchParams }: PageProps<"/admin/problems">) {
  await requireUser({ roles: ["staff", "admin"] });
  const q = await searchParams;
  const rows = await listIssuesForStaff(getDb());
  return (
    <>
      <div className="mb-6 space-y-3">
        {typeof q.ok === "string" && <Alert tone="info">{q.ok}</Alert>}
        {typeof q.error === "string" && <Alert>{q.error}</Alert>}
      </div>
      {rows.length === 0 ? (
        <p className="text-zinc-600">No problems reported.</p>
      ) : (
        <ul className="space-y-3">
          {rows.map(({ i, raisedBy, account, title, side }) => (
            <li key={i.id} className={`rounded-2xl border bg-surface p-5 shadow-sm ${i.category === "safety" && i.status === "open" ? "border-red-300" : "border-zinc-200"}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="font-semibold">{ISSUE_LABEL[i.category]}{i.category === "safety" ? " (safety)" : ""}</p>
                <span className={`rounded-full px-3 py-0.5 text-sm font-medium ${i.status === "open" ? "bg-amber-100 text-amber-900" : "bg-zinc-100 text-zinc-700"}`}>{i.status === "open" ? "Open" : "Resolved"}</span>
              </div>
              <p className="text-sm text-zinc-600">
                {side} {raisedBy} ({account}) · <Link href={`/bookings/${i.bookingId}`} className="text-brand-700 underline">{title ?? "Room"}</Link> · {when(i.createdAt)}
              </p>
              <p className="mt-2 whitespace-pre-wrap text-zinc-800">{i.description}</p>
              {i.status === "open" ? (
                <form action={resolveIssueAction} className="mt-3 space-y-2">
                  <input type="hidden" name="issueId" value={i.id} />
                  <label className="block text-sm">
                    <span className="mb-1 block font-medium">What was done (the reporter sees this)</span>
                    <textarea name="resolution" required minLength={5} maxLength={1000} rows={2} className="block w-full rounded-md border border-zinc-300 bg-surface px-3 py-2" />
                  </label>
                  <button type="submit" className="rounded-md bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-hover">Mark resolved</button>
                </form>
              ) : (
                <p className="mt-2 text-sm text-zinc-700">Resolved: {i.resolution}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
