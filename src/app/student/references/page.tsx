import { Suspense } from "react";
import { PageHeader } from "@/components/app/app-shell";
import { Icon } from "@/components/app/icons";
import { Alert } from "@/components/form";
import { ReferenceLetter } from "@/components/reference-letter";
import { getDb } from "@/db";
import { siteConfig } from "@/lib/site";
import { requireUser } from "@/modules/auth/server";
import { referencesForStudent } from "@/modules/stays/references";
import { referenceSharingAction } from "./actions";

export default function ReferencesPage(props: PageProps<"/student/references">) {
  return (
    <>
      <PageHeader title="Your References" intro="Reference letters from hosts you've stayed with. Hosts you apply to see them automatically. You can also share a private link with anyone else." />
      <Suspense fallback={<div aria-busy className="h-60 animate-pulse rounded-2xl bg-zinc-200/60" />}>
        <List {...props} />
      </Suspense>
    </>
  );
}

async function List({ searchParams }: PageProps<"/student/references">) {
  const me = await requireUser({ roles: ["student"] });
  const q = await searchParams;
  const rows = await referencesForStudent(getDb(), me.id);
  const base = siteConfig().url;
  return (
    <>
      {typeof q.error === "string" && <Alert>{q.error}</Alert>}
      {q.shared && <Alert tone="info">Sharing link turned on.</Alert>}
      {q.unshared && <Alert tone="info">Sharing link turned off. The old link no longer works.</Alert>}
      {rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 bg-surface p-8 text-center">
          <Icon name="file" className="mx-auto size-8 text-zinc-400" />
          <p className="mt-2 font-medium text-zinc-900">No references yet</p>
          <p className="text-sm text-zinc-600">After a stay ends, open the booking and choose &ldquo;Ask for a reference&rdquo;.</p>
        </div>
      ) : (
        <ul className="space-y-8">
          {rows.map((r) => (
            <li key={r.id}>
              <ReferenceLetter r={r} studentName={me.name} />
              <div className="mt-3 flex flex-wrap items-center gap-3 rounded-2xl border border-zinc-200 bg-surface p-4 text-sm">
                {r.shareCode ? (
                  <>
                    <label className="min-w-0 flex-1">
                      <span className="mb-1 block font-medium">Private link</span>
                      <input readOnly value={`${base}/references/${r.shareCode}`} className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 font-mono text-xs" />
                    </label>
                    <a href={`/references/${r.shareCode}`} target="_blank" rel="noopener" className="rounded-full px-4 py-2 font-semibold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">Open to Print</a>
                    <form action={referenceSharingAction}>
                      <input type="hidden" name="referenceId" value={r.id} />
                      <input type="hidden" name="share" value="off" />
                      <button type="submit" className="rounded-full px-4 py-2 font-semibold text-red-700 ring-1 ring-red-300 hover:bg-red-50">Turn Link Off</button>
                    </form>
                  </>
                ) : (
                  <form action={referenceSharingAction} className="flex flex-wrap items-center gap-3">
                    <input type="hidden" name="referenceId" value={r.id} />
                    <input type="hidden" name="share" value="on" />
                    <span className="text-zinc-600">Sharing is off.</span>
                    <button type="submit" className="rounded-full px-4 py-2 font-semibold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">Create a Private Link</button>
                  </form>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
