// The printed look of every receipt, tax invoice and rent receipt (D-062): logo,
// both parties with ABNs, numbered lines with GST shown separately, totals and the
// payment, laid out the way an accountant expects. Prints cleanly on A4.
import type { ReactNode } from "react";
import { formatAud } from "@/lib/money";
import { companyLine } from "@/lib/company";

export type DocParty = { heading: string; name: string; lines: (string | null | undefined | false)[] };
export type DocLine = { description: string; detail?: string; quantity?: string; unitCents?: number; gstCents: number; totalCents: number };
export type DocTotal = { label: string; cents: number; emphasis?: boolean };
export type DocStatus = { label: string; tone: "paid" | "due" | "void" | "info" };

const TONE: Record<DocStatus["tone"], string> = {
  paid: "bg-emerald-50 text-emerald-800 ring-emerald-600/30",
  due: "bg-amber-50 text-amber-900 ring-amber-600/30",
  void: "bg-zinc-100 text-zinc-700 ring-zinc-500/30",
  info: "bg-brand-50 text-brand-800 ring-brand-600/30",
};

export function TaxDocument({
  title,
  status,
  meta,
  from,
  to,
  lines,
  showGstColumn,
  totals,
  payment,
  notes,
  taxNote,
  generatedOn,
}: {
  title: string;
  status?: DocStatus;
  meta: { label: string; value: ReactNode }[];
  from: DocParty;
  to: DocParty;
  lines: DocLine[];
  showGstColumn: boolean;
  totals: DocTotal[];
  payment?: { label: string; value: ReactNode }[];
  notes?: ReactNode[];
  taxNote: ReactNode;
  generatedOn: string;
}) {
  return (
    <article translate="no" className="tax-document overflow-hidden rounded-2xl bg-surface shadow-[0_1px_2px_rgba(0,0,0,0.04),0_12px_40px_-12px_rgba(1,71,80,0.25)] ring-1 ring-zinc-200 print:overflow-visible print:rounded-none print:shadow-none print:ring-0">
      <div aria-hidden className="h-2 bg-gradient-to-r from-brand-800 via-brand-600 to-brand-400 print:[print-color-adjust:exact]" />
      <div className="p-6 sm:p-10 print:px-1 print:pb-0 print:pt-6">
        <header className="flex flex-wrap items-start justify-between gap-6 print:flex-nowrap">
          <div className="flex shrink-0 items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/studynest-mark.svg" alt="" width={48} height={48} className="h-12 w-12" />
            <div>
              <p translate="no" className="font-display text-2xl font-extrabold tracking-tight text-brand-800">StudyNest</p>
              <p className="text-xs font-medium tracking-wide text-zinc-500">Search. Match. Move In.</p>
            </div>
          </div>
          <div className="min-w-0 text-right">
            <h1 className="font-display text-3xl font-extrabold uppercase tracking-[0.08em] text-zinc-900">{title}</h1>
            {status && (
              <span className={`mt-2 inline-block rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wider ring-1 ring-inset ${TONE[status.tone]} print:[print-color-adjust:exact]`}>
                {status.label}
              </span>
            )}
          </div>
        </header>

        <dl className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-zinc-200 ring-1 ring-inset ring-zinc-200 sm:grid-cols-4 print:grid-cols-4">
          {meta.map((m) => (
            <div key={m.label} className="bg-zinc-50 px-4 py-3 print:[print-color-adjust:exact]">
              <dt className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">{m.label}</dt>
              <dd className="mt-0.5 font-semibold tabular-nums">{m.value}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-8 grid gap-6 sm:grid-cols-2 print:grid-cols-2">
          {[from, to].map((p) => (
            <section key={p.heading} aria-label={p.heading}>
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-brand-700">{p.heading}</h2>
              <p className="mt-1 text-base font-bold">{p.name}</p>
              {p.lines.filter(Boolean).map((l) => (
                <p key={String(l)} className="text-sm text-zinc-600">{l}</p>
              ))}
            </section>
          ))}
        </div>

        <table className="mt-8 w-full text-left text-sm">
          <thead>
            <tr className="whitespace-nowrap border-y border-zinc-900 text-[11px] uppercase tracking-wider text-zinc-600">
              <th scope="col" className="py-2 pr-3 font-semibold">#</th>
              <th scope="col" className="py-2 pr-3 font-semibold">Description</th>
              <th scope="col" className="py-2 pr-3 text-right font-semibold">Qty</th>
              <th scope="col" className="py-2 pr-3 text-right font-semibold">Unit price</th>
              {showGstColumn && <th scope="col" className="py-2 pr-3 text-right font-semibold">GST</th>}
              <th scope="col" className="py-2 text-right font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200">
            {lines.map((l, i) => (
              <tr key={i} className="align-top">
                <td className="py-3 pr-3 tabular-nums text-zinc-500">{i + 1}</td>
                <td className="break-words py-3 pr-3">
                  <span className="font-semibold">{l.description}</span>
                  {l.detail && <span className="block text-zinc-600">{l.detail}</span>}
                </td>
                <td className="whitespace-nowrap py-3 pr-3 text-right tabular-nums">{l.quantity ?? "1"}</td>
                <td className="whitespace-nowrap py-3 pr-3 text-right tabular-nums">{formatAud(l.unitCents ?? l.totalCents)}</td>
                {showGstColumn && <td className="whitespace-nowrap py-3 pr-3 text-right tabular-nums">{formatAud(l.gstCents)}</td>}
                <td className="whitespace-nowrap py-3 text-right font-semibold tabular-nums">{formatAud(l.totalCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-6 flex flex-wrap items-start justify-between gap-6">
          <div className="min-w-0 flex-1 text-sm">
            {payment && payment.length > 0 && (
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                {payment.map((p) => (
                  <div key={p.label} className="contents">
                    <dt className="text-zinc-500">{p.label}</dt>
                    <dd className="font-medium">{p.value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
          <dl className="w-full max-w-xs overflow-hidden rounded-xl ring-1 ring-inset ring-zinc-200 sm:w-72 print:w-72">
            {totals.map((t) => (
              <div
                key={t.label}
                className={`flex justify-between gap-4 px-4 py-2 ${t.emphasis ? "bg-brand-600 text-white print:[print-color-adjust:exact]" : "border-b border-zinc-100 text-sm"}`}
              >
                <dt className={t.emphasis ? "font-semibold" : "text-zinc-600"}>{t.label}</dt>
                <dd className={`tabular-nums ${t.emphasis ? "font-display text-lg font-extrabold" : "font-medium"}`}>{formatAud(t.cents)}</dd>
              </div>
            ))}
          </dl>
        </div>

        {notes && notes.length > 0 && (
          <div className="mt-8 rounded-xl bg-brand-50/60 p-4 text-sm text-zinc-700 ring-1 ring-brand-100 print:[print-color-adjust:exact]">
            <h2 className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-brand-800">Notes</h2>
            {notes.map((n, i) => <p key={i} className="mt-1">{n}</p>)}
          </div>
        )}

        <footer className="mt-10 border-t border-zinc-200 pt-4 text-xs leading-relaxed text-zinc-500">
          <p className="font-medium text-zinc-700">{taxNote}</p>
          <p className="mt-2">{companyLine()} · studynest.au · Keep this document for your tax records (the ATO asks for five years).</p>
          <p>Generated by StudyNest on {generatedOn}. Amounts are in Australian dollars.</p>
        </footer>
      </div>
    </article>
  );
}
