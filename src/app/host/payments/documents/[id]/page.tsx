import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/db";
import { formatAud } from "@/lib/money";
import { requireUser } from "@/modules/auth/server";
import { documentTitle, getEntryForViewer, KIND_LABEL } from "@/modules/ledger/ledger";
import { businessDetails, formatAbn } from "@/modules/ledger/server";
import { longDate } from "../../format";
import { PrintButton } from "../../print-button";

export const metadata: Metadata = { title: "Receipt · StudyNest" };

export default function DocumentPage(props: PageProps<"/host/payments/documents/[id]">) {
  return (
    <Suspense fallback={<div aria-busy className="h-96 animate-pulse rounded-2xl bg-zinc-200/60" />}>
      <Document params={props.params} />
    </Suspense>
  );
}

async function Document({ params }: Pick<PageProps<"/host/payments/documents/[id]">, "params">) {
  const me = await requireUser({ roles: ["host", "staff", "admin"] });
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const found = await getEntryForViewer(getDb(), id, me);
  if (!found) notFound();
  const { entry, host, reversed, gstRegistered, signedCents } = found;
  const business = businessDetails();
  const title = documentTitle(entry.kind, gstRegistered);
  const isOwn = entry.hostId === me.id;
  const toHost = signedCents > 0;

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={isOwn ? "/host/payments" : `/admin/hosts/${encodeURIComponent(entry.hostId)}`} className="text-sm font-medium text-brand-700 underline">
          ← Back to {isOwn ? "Payments" : "the host"}
        </Link>
        <PrintButton />
      </div>

      <article className="rounded-2xl border border-zinc-200 bg-surface p-6 shadow-sm sm:p-10 print:border-0 print:p-0 print:shadow-none">
        <header className="mb-8 flex flex-wrap items-start justify-between gap-6 border-b border-zinc-200 pb-6">
          <div>
            <p className="font-display text-xl font-bold text-brand-700">{business.name}</p>
            {business.abn && <p className="text-sm text-zinc-600">ABN {formatAbn(business.abn)}</p>}
            <p className="text-sm text-zinc-600">Wagga Wagga NSW</p>
          </div>
          <div className="text-right">
            <h1 className="font-display text-2xl font-bold text-zinc-900">{title}</h1>
            <p className="text-sm text-zinc-600">No. {entry.documentNumber}</p>
            <p className="text-sm text-zinc-600">Date {longDate(entry.occurredOn)}</p>
          </div>
        </header>

        <section className="mb-8">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{toHost ? "Paid to" : "Received from"}</h2>
          <p className="font-medium text-zinc-900">{host.name}</p>
          <p className="text-sm text-zinc-600">Account {host.accountNumber} · {host.email}</p>
        </section>

        <table className="mb-6 w-full text-left text-sm">
          <thead className="border-b border-zinc-200 text-xs uppercase tracking-wide text-zinc-500">
            <tr>
              <th scope="col" className="py-2 pr-4 font-semibold">Description</th>
              <th scope="col" className="py-2 text-right font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-zinc-100">
              <td className="py-3 pr-4">
                <span className="font-medium text-zinc-900">{KIND_LABEL[entry.kind]}</span>
                <span className="block text-zinc-600">{entry.description}</span>
              </td>
              <td className="py-3 text-right tabular-nums">{formatAud(entry.amountCents)}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" className="pt-3 pr-4 text-right font-semibold">{toHost ? "Total paid to you" : "Total paid"}</th>
              <td className="pt-3 text-right font-display text-lg font-bold tabular-nums">{formatAud(entry.amountCents)}</td>
            </tr>
            {gstRegistered && entry.gstCents > 0 && (
              <tr>
                <th scope="row" className="pt-1 pr-4 text-right font-normal text-zinc-600">Includes GST of</th>
                <td className="pt-1 text-right tabular-nums text-zinc-600">{formatAud(entry.gstCents)}</td>
              </tr>
            )}
          </tfoot>
        </table>

        <dl className="mb-8 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[10rem_1fr]">
          {entry.paymentMethod && (
            <>
              <dt className="text-zinc-500">{toHost ? "Paid by" : "Paid with"}</dt>
              <dd>{entry.paymentMethod}</dd>
            </>
          )}
          {reversed && (
            <>
              <dt className="text-zinc-500">Cancels</dt>
              <dd>{reversed.documentNumber} ({KIND_LABEL[reversed.kind].toLowerCase()} of {formatAud(reversed.amountCents)}, {longDate(reversed.occurredOn)})</dd>
            </>
          )}
          {entry.kind === "police_check_fee" && (
            <>
              <dt className="text-zinc-500">Refund</dt>
              <dd>Refundable after your first successful hosting with StudyNest. The refund gets its own receipt.</dd>
            </>
          )}
        </dl>

        <footer className="border-t border-zinc-200 pt-4 text-xs text-zinc-500">
          {gstRegistered ? (
            <p>Prices include GST.</p>
          ) : (
            <p>{business.name} is not registered for GST. No GST is included in this amount, so it can&apos;t be claimed as a GST credit.</p>
          )}
          <p className="mt-1">Questions about this {title.toLowerCase()}? Message us from your StudyNest account.</p>
        </footer>
      </article>
    </>
  );
}
