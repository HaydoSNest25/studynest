import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { feeInvoices } from "@/db/schema";
import { formatAud } from "@/lib/money";
import { requireUser } from "@/modules/auth/server";
import { getBillingDetails } from "@/modules/billing/billing";
import { documentTitle, getEntryForViewer, KIND_LABEL, sydneyToday } from "@/modules/ledger/ledger";
import { businessDetails, formatAbn } from "@/modules/ledger/server";
import { TaxDocument, type DocParty, type DocStatus, type DocTotal } from "@/components/documents/tax-document";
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
  const db = getDb();
  const found = await getEntryForViewer(db, id, me);
  if (!found) notFound();
  const { entry, host, reversed, gstRegistered, signedCents } = found;
  const [billing, [invoice]] = await Promise.all([
    getBillingDetails(db, entry.hostId),
    db.select().from(feeInvoices).where(eq(feeInvoices.ledgerEntryId, entry.id)),
  ]);
  const business = businessDetails();
  const title = documentTitle(entry.kind, gstRegistered);
  const isOwn = entry.hostId === me.id;
  const isRent = entry.kind === "rent_received" || entry.kind === "rent_refunded";
  const gst = gstRegistered ? entry.gstCents : 0;

  const studynest: DocParty = {
    heading: entry.kind === "police_check_refund" || entry.kind === "management_fee_refunded" || entry.kind === "correction" ? "Issued by" : "From",
    name: business.name,
    lines: [business.abn && `ABN ${formatAbn(business.abn)}`, "Wagga Wagga NSW, Australia", "Support: message us from your StudyNest account"],
  };
  const hostParty: DocParty = {
    heading: entry.kind === "rent_refunded" ? "Refunded by" : isRent ? "Received by" : signedCents > 0 ? "Paid to" : "Bill to",
    name: billing.legalName ?? host.name,
    lines: [
      billing.legalName && billing.legalName !== host.name && `Attention: ${host.name}`,
      billing.abn && `ABN ${formatAbn(billing.abn)}`,
      billing.address,
      `Account ${host.accountNumber}`,
      host.email,
    ],
  };

  const status: DocStatus =
    entry.kind === "correction"
      ? { label: "Correction", tone: "void" }
      : invoice?.status === "cancelled"
        ? { label: "Cancelled", tone: "void" }
        : invoice?.status === "unpaid"
          ? { label: invoice.dueOn < sydneyToday() ? "Overdue" : "Payment due", tone: "due" }
          : entry.kind === "police_check_refund" || entry.kind === "management_fee_refunded" || entry.kind === "rent_refunded"
            ? { label: "Refunded", tone: "info" }
            : { label: "Paid", tone: "paid" };

  const totals: DocTotal[] = gstRegistered && !isRent
    ? [
        { label: "Subtotal (excl. GST)", cents: entry.amountCents - gst },
        { label: "GST (10%)", cents: gst },
        { label: "Total (incl. GST)", cents: entry.amountCents, emphasis: true },
      ]
    : [{ label: entry.kind === "rent_refunded" ? "Rent refunded" : isRent ? "Rent received" : "Total", cents: entry.amountCents, emphasis: true }];
  if (invoice && invoice.status === "unpaid") totals.push({ label: "Balance due", cents: invoice.amountCents });

  const meta = [
    { label: `${title} no.`, value: entry.documentNumber },
    { label: "Date issued", value: longDate(entry.occurredOn) },
    invoice ? { label: invoice.status === "paid" ? "Paid on" : "Due date", value: longDate(invoice.paidOn ?? invoice.dueOn) } : { label: "Account", value: host.accountNumber },
    { label: "Reference", value: entry.bookingRef ?? "None" },
  ];

  const notes = [
    reversed && `This ${title.toLowerCase()} cancels ${reversed.documentNumber}: ${KIND_LABEL[reversed.kind].toLowerCase()} of ${formatAud(reversed.amountCents)} dated ${longDate(reversed.occurredOn)}.`,
    entry.kind === "police_check_fee" && "This fee is refunded after your first successful hosting with StudyNest. The refund gets its own document.",
    isRent && "A record of rent that reached you through StudyNest. Rent for residential accommodation is generally input taxed, so no GST is included. StudyNest's fee has its own document.",
    entry.kind === "management_fee" && invoice?.status === "unpaid" && `Please pay by ${longDate(invoice.dueOn)} quoting ${entry.documentNumber}. Payment details are on your Payments page.`,
  ].filter((n): n is string => Boolean(n));

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={isOwn ? "/host/payments" : `/admin/hosts/${encodeURIComponent(entry.hostId)}`} className="text-sm font-medium text-brand-700 underline">
          ← Back to {isOwn ? "Payments" : "the host"}
        </Link>
        <PrintButton />
      </div>
      <TaxDocument
        title={title}
        status={status}
        meta={meta}
        from={isRent ? { heading: "Recorded by", name: business.name, lines: studynest.lines } : studynest}
        to={hostParty}
        lines={[{ description: KIND_LABEL[entry.kind], detail: entry.description, gstCents: isRent ? 0 : gst, totalCents: entry.amountCents }]}
        showGstColumn={gstRegistered && !isRent}
        totals={totals}
        payment={[
          entry.paymentMethod ? { label: signedCents > 0 ? "Paid by" : "Payment method", value: entry.paymentMethod } : null,
          !isRent && !gstRegistered ? { label: "GST", value: "Not charged" } : null,
        ].filter((p): p is { label: string; value: string } => p !== null)}
        notes={notes}
        taxNote={
          gstRegistered
            ? isRent
              ? "No GST is included in residential rent."
              : `${business.name} is registered for GST. This document is a ${title.toLowerCase()} for GST purposes.`
            : `${business.name} is not registered for GST, so no GST is charged and none can be claimed as a GST credit.`
        }
        generatedOn={longDate(sydneyToday())}
      />
    </>
  );
}
