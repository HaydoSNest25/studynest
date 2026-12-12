import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/db";
import { formatAud } from "@/lib/money";
import { requireUser } from "@/modules/auth/server";
import { accountNumberOf } from "@/modules/accounts/accounts";
import { isGstRegistered, KIND_LABEL, listHostEntries, totals } from "@/modules/ledger/ledger";
import { businessDetails, formatAbn } from "@/modules/ledger/server";
import { longDate } from "../format";
import { getBillingDetails } from "@/modules/billing/billing";
import { PrintButton } from "../print-button";
import { fyFromParam } from "./fy";

export const metadata: Metadata = { title: "Statement · StudyNest" };

export default function StatementPage(props: PageProps<"/host/payments/statement">) {
  return (
    <Suspense fallback={<div aria-busy className="h-96 animate-pulse rounded-2xl bg-zinc-200/60" />}>
      <Statement searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Statement({ searchParams }: Pick<PageProps<"/host/payments/statement">, "searchParams">) {
  const me = await requireUser({ roles: ["host"] });
  const fy = fyFromParam((await searchParams).fy);
  if (!fy) notFound();
  const db = getDb();
  const [rows, gstNow, account, billing] = await Promise.all([listHostEntries(db, me.id, fy), isGstRegistered(db), accountNumberOf(db, me.id), getBillingDetails(db, me.id)]);
  const sum = totals(rows);
  const business = businessDetails();
  const cell = "py-2.5 pr-4";

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href="/host/payments" className="text-sm font-medium text-brand-700 underline">← Back to Payments</Link>
        <div className="flex flex-wrap items-center gap-4">
          <a href={`/host/payments/statement/download?fy=${fy.start}`} className="text-sm font-medium text-brand-700 underline">Download spreadsheet (CSV)</a>
          <PrintButton />
        </div>
      </div>

      <article translate="no" className="overflow-hidden rounded-2xl bg-surface shadow-[0_1px_2px_rgba(0,0,0,0.04),0_12px_40px_-12px_rgba(1,71,80,0.25)] ring-1 ring-zinc-200 print:overflow-visible print:rounded-none print:shadow-none print:ring-0">
        <div aria-hidden className="h-2 bg-gradient-to-r from-brand-800 via-brand-600 to-brand-400 print:[print-color-adjust:exact]" />
        <div className="p-6 sm:p-10 print:px-1 print:pb-0 print:pt-6">
        <header className="mb-8 flex flex-wrap items-start justify-between gap-6 border-b border-zinc-200 pb-6 print:flex-nowrap">
          <div className="flex shrink-0 items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/studynest-mark.svg" alt="" width={48} height={48} className="h-12 w-12" />
            <div>
              <p className="whitespace-nowrap font-display text-xl font-extrabold text-brand-800">{business.name}</p>
              {business.abn && <p className="text-sm text-zinc-600">ABN {formatAbn(business.abn)}</p>}
            </div>
          </div>
          <div className="min-w-0 text-right">
            <h1 className="font-display text-2xl font-extrabold uppercase tracking-[0.06em] text-zinc-900">Statement {fy.label}</h1>
            <p className="text-sm text-zinc-600">Financial year {longDate(fy.from)} to {longDate(fy.to)}</p>
            <p className="mt-2 text-sm font-semibold">{billing.legalName ?? me.name}</p>
            {billing.abn && <p className="text-sm text-zinc-600">ABN {formatAbn(billing.abn)}</p>}
            {billing.address && <p className="text-sm text-zinc-600">{billing.address}</p>}
            <p className="text-sm text-zinc-600">Account {account}</p>
            <p className="break-all text-sm text-zinc-600">{me.email}</p>
          </div>
        </header>

        <dl className="mb-8 grid gap-3 sm:grid-cols-3 print:grid-cols-3">
          {[
            ["Received", sum.received],
            ["Paid to StudyNest", sum.paid],
            ["Net", sum.net],
          ].map(([label, cents]) => (
            <div key={label} className="min-w-0 rounded-xl bg-zinc-50 p-4 ring-1 ring-inset ring-zinc-200 print:ring-zinc-300">
              <dt className="text-sm text-zinc-600">{label}</dt>
              <dd className="font-display text-xl font-bold tabular-nums">
                {Number(cents) < 0 ? "−" : ""}
                {formatAud(Math.abs(Number(cents)))}
              </dd>
            </div>
          ))}
        </dl>

        {rows.length === 0 ? (
          <p className="rounded-xl border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-600">
            Nothing happened in this financial year.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] table-fixed text-left text-sm print:min-w-0 print:text-[12px]">
              <colgroup>
                <col className="w-[6.75rem] print:w-[5.75rem]" />
                <col className="w-[6.5rem] print:w-[5.5rem]" />
                <col />
                <col className="w-[6.5rem] print:w-[5.25rem]" />
                <col className="w-[6.5rem] print:w-[5.25rem]" />
              </colgroup>
              <thead className="border-b border-zinc-200 text-xs uppercase tracking-wide whitespace-nowrap text-zinc-500">
                <tr>
                  <th scope="col" className={`${cell} font-semibold`}>Date</th>
                  <th scope="col" className={`${cell} font-semibold`}>No.</th>
                  <th scope="col" className={`${cell} font-semibold`}>Description</th>
                  <th scope="col" className={`${cell} text-right font-semibold`}>Paid</th>
                  <th scope="col" className="py-2.5 text-right font-semibold">Received</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {rows.map((r) => (
                  <tr key={r.id} className="break-inside-avoid">
                    <td className={`${cell} whitespace-nowrap`}>{longDate(r.occurredOn)}</td>
                    <td className={`${cell} whitespace-nowrap tabular-nums`}>{r.documentNumber}</td>
                    <td className={`${cell} break-words`}>
                      {KIND_LABEL[r.kind]}
                      <span className="block text-xs text-zinc-500">{r.description}</span>
                    </td>
                    <td className={`${cell} whitespace-nowrap text-right tabular-nums`}>{r.signedCents < 0 ? formatAud(-r.signedCents) : ""}</td>
                    <td className="whitespace-nowrap py-2.5 text-right tabular-nums">{r.signedCents > 0 ? formatAud(r.signedCents) : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <footer className="mt-8 border-t border-zinc-200 pt-4 text-xs text-zinc-500">
          {sum.gst !== 0 ? (
            <p>GST included in amounts paid to StudyNest, after refunds: {formatAud(Math.abs(sum.gst))}. Each tax invoice shows the details.</p>
          ) : (
            <p>
              No GST is included in these amounts{gstNow ? "" : `: ${business.name} is not registered for GST`}.
            </p>
          )}
          <p className="mt-1">
            Rent and payouts to your bank are also shown in your Stripe dashboard. This statement lists money between you
            and StudyNest, with a numbered receipt for each line.
          </p>
        </footer>
      </div>
      </article>
    </>
  );
}
