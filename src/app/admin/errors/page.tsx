import { Suspense } from "react";
import { PageHeader } from "@/components/app/app-shell";
import { BrandLoader } from "@/components/brand-loader";
import { Alert } from "@/components/form";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { openErrors } from "@/modules/monitoring/errors";
import { resolveErrorAction } from "./actions";

const when = (d: Date) => new Intl.DateTimeFormat("en-AU", { dateStyle: "medium", timeStyle: "short", timeZone: "Australia/Sydney" }).format(d);
const KIND: Record<string, string> = { render: "Page", route: "File or API", action: "Form", proxy: "Proxy" };

export default function ErrorsPage(props: PageProps<"/admin/errors">) {
  return (
    <>
      <PageHeader
        title="Errors"
        intro="Things that went wrong on the server, grouped so one problem shows once with a count. Personal details are removed before saving. Mark one fixed once it's sorted; it comes back if it happens again."
      />
      <Suspense fallback={<BrandLoader />}>
        <List {...props} />
      </Suspense>
    </>
  );
}

async function List({ searchParams }: PageProps<"/admin/errors">) {
  await requireUser({ roles: ["staff", "admin"] });
  const q = await searchParams;
  const rows = await openErrors(getDb());
  return (
    <>
      {q.ok && <div className="mb-6"><Alert tone="info">Marked fixed.</Alert></div>}
      {rows.length === 0 ? (
        <p className="text-zinc-600">No open errors. All good.</p>
      ) : (
        <ul className="space-y-3">
          {rows.map((e) => (
            <li key={e.id} className="rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-mono text-sm break-words text-zinc-900">{e.message}</p>
                  <p className="mt-1 text-sm text-zinc-600">
                    {KIND[e.kind] ?? e.kind} · {e.route} · {e.count} time{e.count === 1 ? "" : "s"} · last {when(e.lastSeen)} · first {when(e.firstSeen)}
                    {e.digest ? ` · ref ${e.digest}` : ""}
                  </p>
                </div>
                <form action={resolveErrorAction}>
                  <input type="hidden" name="id" value={e.id} />
                  <button type="submit" className="rounded-md px-3 py-2 text-sm font-semibold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">Mark fixed</button>
                </form>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
