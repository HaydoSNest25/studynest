import { Suspense } from "react";
import { getDb } from "@/db";
import { formatAud } from "@/lib/money";
import { supplyByTown } from "@/modules/admin/supply";
import { requireUser } from "@/modules/auth/server";
import { AdminPage } from "../ui";
import { BrandLoader } from "@/components/brand-loader";

export default function SupplyPage() {
  return (
    <AdminPage title="Supply by town">
      <Suspense fallback={<BrandLoader />}>
        <Report />
      </Suspense>
    </AdminPage>
  );
}

const th = "px-4 py-3 text-left text-xs font-semibold tracking-wide text-zinc-500 uppercase";
const td = "px-4 py-3 tabular-nums";

async function Report() {
  await requireUser({ roles: ["staff", "admin"] });
  const rows = await supplyByTown(getDb());
  const total = rows.reduce(
    (t, r) => ({ places: t.places + r.placesLive, hosts: t.hosts + r.hostsApproved, pipeline: t.pipeline + r.hostsInProgress + r.hostsToReview }),
    { places: 0, hosts: 0, pipeline: 0 },
  );
  return (
    <>
      <p className="mb-6 max-w-2xl text-zinc-600">
        Where hosts and rooms are, to decide where to recruit next. &ldquo;Live&rdquo; means approved by our team.
        Towns are grouped as hosts typed them, ignoring capitals and spaces.
      </p>
      <dl className="mb-6 grid gap-4 sm:grid-cols-3">
        {[
          ["Student places live", total.places],
          ["Approved hosts", total.hosts],
          ["Hosts in the pipeline", total.pipeline],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-zinc-200 bg-surface p-5">
            <dt className="text-sm text-zinc-600">{label}</dt>
            <dd className="mt-1 font-display text-3xl font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-300 p-8 text-center text-zinc-600">No hosts have named a town yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-surface">
          <table className="min-w-full divide-y divide-zinc-200 text-sm">
            <caption className="sr-only">Hosts and rooms by town</caption>
            <thead className="bg-zinc-50">
              <tr>
                <th scope="col" className={th}>Town</th>
                <th scope="col" className={th}>Places live</th>
                <th scope="col" className={th}>Rooms live</th>
                <th scope="col" className={th}>Median weekly price</th>
                <th scope="col" className={th}>Approved hosts</th>
                <th scope="col" className={th}>Hosts to review</th>
                <th scope="col" className={th}>Hosts signing up</th>
                <th scope="col" className={th}>Rooms to review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {rows.map((r) => (
                <tr key={r.town}>
                  <th scope="row" className="px-4 py-3 text-left font-medium">{r.town}</th>
                  <td className={`${td} font-semibold`}>{r.placesLive}</td>
                  <td className={td}>{r.listingsLive}</td>
                  <td className={td}>{r.medianWeeklyCents == null ? "—" : formatAud(r.medianWeeklyCents)}</td>
                  <td className={td}>{r.hostsApproved}</td>
                  <td className={td}>{r.hostsToReview}</td>
                  <td className={td}>{r.hostsInProgress}</td>
                  <td className={td}>{r.listingsInReview}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
