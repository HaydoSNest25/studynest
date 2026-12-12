import Link from "next/link";
import { Suspense } from "react";
import { getDb } from "@/db";
import { formatAud } from "@/lib/money";
import { listAgreementsForStaff, listTemplates } from "@/modules/agreements/agreements";
import { requireUser } from "@/modules/auth/server";
import { AdminPage, Badge, Notice } from "../ui";
import { approveTemplateAction } from "./actions";
import { BrandLoader } from "@/components/brand-loader";

const day = (d: Date) => new Intl.DateTimeFormat("en-AU", { dateStyle: "medium", timeZone: "Australia/Sydney" }).format(d);

const KIND_LABEL = { lodger: "Lodger agreement", tenancy: "Residential tenancy agreement (granny flats, self-contained)", occupancy: "Occupancy agreement (boarding houses, student residences)" } as const;

export default function AgreementsAdminPage(props: PageProps<"/admin/agreements">) {
  return (
    <AdminPage title="Agreements">
      <Suspense fallback={<BrandLoader />}>
        <Agreements {...props} />
      </Suspense>
    </AdminPage>
  );
}

async function Agreements({ searchParams }: PageProps<"/admin/agreements">) {
  const me = await requireUser({ roles: ["staff", "admin"] });
  const db = getDb();
  const [templates, recent] = await Promise.all([listTemplates(db), listAgreementsForStaff(db)]);
  const isAdmin = me.roles.includes("admin");
  return (
    <>
      <Notice searchParams={await searchParams} />
      <section className="mb-8 rounded-xl border border-zinc-200 bg-surface p-6">
        <h2 className="mb-1 text-lg font-bold">Agreement Wording</h2>
        <p className="mb-4 max-w-2xl text-sm text-zinc-600">
          The wording is kept in the code so every change is reviewed. Until a lawyer approves a version, every agreement made from it is marked DRAFT and is for testing only.
        </p>
        <ul className="space-y-4">
          {templates.map((t) => (
            <li key={t.id} className="rounded-lg border border-zinc-200 p-4 text-sm">
              <p className="flex flex-wrap items-center gap-2">
                <strong>{KIND_LABEL[t.kind]}, version {t.version}</strong>
                {t.status === "lawyer_approved" ? <Badge tone="brand">Lawyer approved {t.approvedAt ? day(t.approvedAt) : ""}</Badge> : <Badge tone="amber">Draft, not legally reviewed</Badge>}
                {t.active && <Badge>In use</Badge>}
              </p>
              {t.approvalNote && <p className="mt-1 text-zinc-600">Approval: {t.approvalNote}</p>}
              {t.text && (
                <details className="mt-2">
                  <summary className="cursor-pointer text-brand-700">Read the wording</summary>
                  <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap rounded bg-zinc-50 p-3 font-sans text-[13px]">{t.text}</pre>
                </details>
              )}
              {isAdmin && t.status !== "lawyer_approved" && (
                <form action={approveTemplateAction} className="mt-3 flex flex-wrap items-end gap-2">
                  <input type="hidden" name="templateId" value={t.id} />
                  <label className="min-w-72 flex-1">Who approved it, and when
                    <input name="note" required minLength={5} maxLength={500} placeholder="e.g. Smith Legal, email 12 Feb 2027" className="mt-1 block w-full rounded-md border border-zinc-300 px-3 py-1.5" />
                  </label>
                  <button className="rounded-md bg-brand-600 px-3 py-1.5 font-medium text-white hover:bg-brand-hover">Mark Lawyer Approved</button>
                </form>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-xl border border-zinc-200 bg-surface p-6">
        <h2 className="mb-4 text-lg font-bold">Recent Offers and Agreements</h2>
        {recent.length === 0 ? (
          <p className="text-zinc-600">None yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-zinc-500">
                <tr><th className="py-2 pr-4 font-medium">Agreement</th><th className="py-2 pr-4 font-medium">Room</th><th className="py-2 pr-4 font-medium">Rent</th><th className="py-2 pr-4 font-medium">Dates</th><th className="py-2 font-medium">Status</th></tr>
              </thead>
              <tbody>
                {recent.map(({ a, title }) => (
                  <tr key={a.id} className="border-t border-zinc-100">
                    <td className="py-2 pr-4"><Link href={`/agreements/${a.id}`} className="text-brand-700 underline">SN-AG-{a.id}</Link>{a.draftTemplate ? " (draft)" : ""}</td>
                    <td className="py-2 pr-4">{title ?? "Room"}</td>
                    <td className="py-2 pr-4">{formatAud(a.weeklyRentCents)}/wk</td>
                    <td className="py-2 pr-4">{a.startsOn} to {a.endsOn}</td>
                    <td className="py-2">{a.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
