import { nccResultsWaiting } from "@/modules/background-checks/background-checks";
import { Pagination } from "@/components/pagination";
import { paginate, pageHref } from "@/lib/paginate";
import Link from "next/link";
import { Suspense } from "react";
import { getDb } from "@/db";
import { hostStatus } from "@/db/schema";
import { requireStaff } from "@/modules/auth/server";
import { listHosts } from "@/modules/hosts/onboarding";
import { pendingProofHosts } from "@/modules/hosts/property-proofs";
import { STATUS_INFO, statusTone } from "../../host/labels";
import { AdminPage, Badge, sydney, Tab } from "../ui";
import { BrandLoader } from "@/components/brand-loader";

export default function HostsPage({ searchParams }: PageProps<"/admin/hosts">) {
  return (
    <AdminPage title="Hosts">
      <Suspense fallback={<BrandLoader />}>
        <List searchParams={searchParams} />
      </Suspense>
    </AdminPage>
  );
}

async function List({ searchParams }: Pick<PageProps<"/admin/hosts">, "searchParams">) {
  await requireStaff("hosts");
  const q = await searchParams;
  const status = hostStatus.enumValues.find((s) => s === q.status);
  const photo = q.photo === "pending";
  const pg = paginate(await listHosts(getDb(), status, photo), q.page);
  const rows = pg.rows;
  const docsToCheck = await pendingProofHosts(getDb(), rows.map((r) => r.userId));
  const policeReady = await nccResultsWaiting(getDb());
  return (
    <>
      {policeReady.length > 0 && (
        <section id="police-results" aria-labelledby="police-results-title" className="mb-6 rounded-2xl border border-amber-300 bg-surface p-5 shadow-sm">
          <h2 id="police-results-title" className="mb-1 text-lg font-semibold">Police Check Results to Record</h2>
          <p className="mb-2 text-sm text-zinc-600">National Crime Check has a result. Read it in NCC&apos;s dashboard, then record only the outcome and date on the host&apos;s page.</p>
          <ul className="divide-y divide-zinc-200 text-sm">
            {policeReady.map((c) => (
              <li key={c.id} className="py-2">
                <Link href={`/admin/hosts/${encodeURIComponent(c.hostId)}`} className="font-medium text-brand-700 underline"><span translate="no">{c.subjectName}</span>, NCC #{c.externalRef}</Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="mb-4 flex flex-wrap gap-2">
        <Tab href="/admin/hosts" active={!status && !photo}>All</Tab>
        {hostStatus.enumValues.map((s) => (
          <Tab key={s} href={`/admin/hosts?status=${s}`} active={status === s}>{STATUS_INFO[s].label}</Tab>
        ))}
        <Tab href="/admin/hosts?photo=pending" active={photo}>Photos to check</Tab>
      </div>
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-300 p-8 text-center text-zinc-600">No hosts here.</p>
      ) : (
        <ul className="space-y-3">
          {rows.map((h) => (
            <li key={h.userId} className="overflow-hidden rounded-xl border border-zinc-200 bg-surface shadow-sm transition hover:border-brand-300">
              <Link href={`/admin/hosts/${encodeURIComponent(h.userId)}`} className="flex flex-col gap-1 p-4 hover:bg-zinc-50 sm:flex-row sm:items-center sm:gap-4">
                <span className="w-32 flex-none"><Badge tone={statusTone(h.status)}>{STATUS_INFO[h.status].label}</Badge></span>
                <span className="flex-1">
                  <span className="font-medium">{h.name}</span>{" "}
                  <span className="text-zinc-500">· {[h.suburb, h.town].filter(Boolean).join(", ") || "No town yet"}</span>
                  {h.photoPending && <> <Badge tone="amber">Photo to check</Badge></>}
                  {docsToCheck.has(h.userId) && <> <Badge tone="amber">Documents to check</Badge></>}
                </span>
                <span className="flex-none text-sm text-zinc-500">
                  {h.submittedAt ? `Sent ${sydney(h.submittedAt)}` : `Updated ${sydney(h.updatedAt)}`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pagination page={pg.page} pages={pg.pages} href={(n) => pageHref("/admin/hosts", q, n)} label="Hosts pages" />
    </>
  );
}
