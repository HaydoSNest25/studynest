import { Suspense } from "react";
import { PageHeader } from "@/components/app/app-shell";
import { Alert } from "@/components/form";
import { getDb } from "@/db";
import { openDeletionRequests } from "@/modules/accounts/deletion";
import { requireUser } from "@/modules/auth/server";
import { completeDeletionAction, refuseDeletionAction } from "./actions";
import { BrandLoader } from "@/components/brand-loader";

const when = (d: Date) => new Intl.DateTimeFormat("en-AU", { dateStyle: "medium", timeZone: "Australia/Sydney" }).format(d);
const DAY = 86_400_000;
/** Days left of the 30 we promise, from when they asked. */
const daysLeftOf = (requestedAt: Date) => 30 - Math.floor((Date.now() - requestedAt.getTime()) / DAY);

export default function DeletionsPage(props: PageProps<"/admin/deletions">) {
  return (
    <>
      <PageHeader
        title="Deletion requests"
        intro="People who asked for their account to be deleted. Action each within 30 days. Deleting removes their details, photos, documents and sign-ins. Bookings, payments, agreements, reviews and messages stay as records with the name removed."
      />
      <Suspense fallback={<BrandLoader />}>
        <List {...props} />
      </Suspense>
    </>
  );
}

async function List({ searchParams }: PageProps<"/admin/deletions">) {
  await requireUser({ roles: ["staff", "admin"] });
  const q = await searchParams;
  const rows = await openDeletionRequests(getDb());
  return (
    <>
      <div className="mb-6 space-y-3">
        {typeof q.ok === "string" && <Alert tone="info">{q.ok}</Alert>}
        {typeof q.error === "string" && <Alert>{q.error}</Alert>}
      </div>
      {rows.length === 0 ? (
        <p className="text-zinc-600">No deletion requests waiting.</p>
      ) : (
        <ul className="space-y-4">
          {rows.map(({ r, name, email, blockers }) => {
            const daysLeft = daysLeftOf(r.requestedAt);
            return (
              <li key={r.id} className="rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-zinc-900">{name} <span className="font-normal text-zinc-500">({r.accountNumber})</span></p>
                    <p className="text-sm text-zinc-600">{email} · asked {when(r.requestedAt)}</p>
                    {r.reason && <p className="mt-2 text-sm text-zinc-700">Reason: {r.reason}</p>}
                  </div>
                  <span className={`rounded-full px-3 py-1 text-sm font-medium ${daysLeft <= 7 ? "bg-amber-100 text-amber-900" : "bg-zinc-100 text-zinc-700"}`}>
                    {daysLeft > 0 ? `${daysLeft} day${daysLeft === 1 ? "" : "s"} left` : "Overdue"}
                  </span>
                </div>
                {blockers.length > 0 ? (
                  <div className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-950 ring-1 ring-amber-200">
                    <p className="font-medium">Can&apos;t delete yet:</p>
                    <ul className="ml-5 list-disc">{blockers.map((b) => <li key={b}>{b}</li>)}</ul>
                  </div>
                ) : (
                  <form action={completeDeletionAction} className="mt-4 flex flex-wrap items-center gap-3">
                    <input type="hidden" name="requestId" value={r.id} />
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" name="confirm" required className="size-4" /> I understand this can&apos;t be undone
                    </label>
                    <button type="submit" className="rounded-md bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800">Delete account</button>
                  </form>
                )}
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm font-medium text-brand-700">Can&apos;t delete? Tell them why</summary>
                  <form action={refuseDeletionAction} className="mt-2 flex flex-wrap items-end gap-2">
                    <input type="hidden" name="requestId" value={r.id} />
                    <label className="text-sm">
                      <span className="mb-1 block font-medium">What they need to know</span>
                      <textarea name="note" required minLength={10} maxLength={1000} rows={2} className="block w-96 max-w-full rounded-md border border-zinc-300 bg-surface px-3 py-2" />
                    </label>
                    <button type="submit" className="rounded-md border border-zinc-300 px-3 py-2 text-sm font-semibold hover:bg-zinc-50">Send and close request</button>
                  </form>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
