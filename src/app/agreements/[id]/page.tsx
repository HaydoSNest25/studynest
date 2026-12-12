import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Alert } from "@/components/form";
import { getDb } from "@/db";
import { formatAud } from "@/lib/money";
import { CONSENT_TEXT, getAgreement } from "@/modules/agreements/agreements";
import { requireUser } from "@/modules/auth/server";
import { bookingForAgreement } from "@/modules/bookings/bookings";
import { PrintButton } from "@/app/host/payments/print-button";
import { declineAction, signAction, withdrawOfferAction } from "../actions";

const when = (d: Date) => new Intl.DateTimeFormat("en-AU", { dateStyle: "long", timeStyle: "short", timeZone: "Australia/Sydney" }).format(d);
const STATUS: Record<string, string> = {
  offered: "Offer waiting for the student to sign",
  signed: "Signed by both",
  declined: "Declined by the student",
  withdrawn: "Withdrawn by the host",
  expired: "Offer lapsed (not signed within 7 days)",
};

export default function AgreementPage(props: PageProps<"/agreements/[id]">) {
  return (
    <Suspense fallback={<div aria-busy className="h-80 animate-pulse rounded-2xl bg-zinc-200/60" />}>
      <AgreementView {...props} />
    </Suspense>
  );
}

function Body({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <div className="space-y-2 text-[15px] leading-relaxed text-zinc-800">
      {lines.map((line, i) => {
        if (i === 0) return <h2 key={i} className="text-center font-display text-xl font-bold tracking-wide">{line}</h2>;
        if (line.startsWith("## ")) return <h3 key={i} className="pt-3 font-semibold text-zinc-900">{line.slice(3)}</h3>;
        if (line.startsWith("- ")) return <p key={i} className="pl-5 -indent-3">• {line.slice(2)}</p>;
        if (!line.trim()) return null;
        return <p key={i} className="whitespace-pre-wrap">{line}</p>;
      })}
    </div>
  );
}

async function AgreementView({ params, searchParams }: PageProps<"/agreements/[id]">) {
  const me = await requireUser();
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const data = await getAgreement(getDb(), me, id);
  if (!data) notFound();
  const q = await searchParams;
  const { agreement: ag, signatures, role, otherContact, contactsFrom, intact } = data;
  const hostSig = signatures.find((s) => s.role === "host");
  const studentSig = signatures.find((s) => s.role === "student");
  const booking = ag.status === "signed" ? await bookingForAgreement(getDb(), ag.id) : null;
  const back = role === "host" ? `/host/applications/${ag.applicationId}` : role === "student" ? "/student/applications" : "/admin/agreements";

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={back} className="text-sm font-medium text-brand-700 underline">Back</Link>
        <PrintButton />
      </div>
      <div className="mb-6 space-y-3 print:hidden">
        {typeof q.error === "string" && <Alert>{q.error}</Alert>}
        {q.sent && <Alert tone="info">Offer sent and signed by you. We&apos;ve emailed the student; they have 7 days to sign.</Alert>}
        {q.signed && <Alert tone="info">Signed. The room is yours once the first rent is paid. Phone numbers and emails are shared when the stay starts; until then, use StudyNest messages.</Alert>}
        {q.withdrawn && <Alert tone="info">Offer withdrawn. The application is back on your shortlist.</Alert>}
      </div>

      {ag.draftTemplate && (
        <p role="note" className="mb-6 rounded-xl border-2 border-amber-400 bg-amber-50 p-4 font-semibold text-amber-950">
          DRAFT WORDING, FOR TESTING ONLY. This agreement has not been reviewed by a lawyer. Don&apos;t rely on it for a real stay.
        </p>
      )}
      {!intact && <Alert>This agreement&apos;s stored text doesn&apos;t match its fingerprint. Contact StudyNest before relying on it.</Alert>}

      <div className="mb-6 flex flex-wrap gap-x-8 gap-y-2 text-sm text-zinc-700">
        <p><span className="text-zinc-500">Status:</span> <strong>{STATUS[ag.status]}</strong></p>
        <p><span className="text-zinc-500">Rent:</span> {formatAud(ag.weeklyRentCents)} a week</p>
        <p><span className="text-zinc-500">Agreement ID:</span> SN-AG-{ag.id}</p>
        {ag.status === "offered" && <p><span className="text-zinc-500">Offer open until:</span> {when(ag.expiresAt)}</p>}
      </div>

      <p className="mb-2 text-sm text-zinc-600 print:hidden">The agreement is shown in English, the version that applies, even if your browser translates the rest of the page.</p>
      <article translate="no" className="rounded-2xl border border-zinc-200 bg-surface p-6 shadow-sm sm:p-10 print:border-0 print:p-0 print:shadow-none">
        {ag.draftTemplate && <p className="mb-4 text-center text-sm font-bold uppercase tracking-widest text-amber-800">Draft: not legally reviewed</p>}
        <Body text={ag.body} />
        <section aria-labelledby="sig-title" className="mt-8 border-t border-zinc-200 pt-6">
          <h3 id="sig-title" className="mb-3 font-semibold">Signatures</h3>
          <dl className="grid gap-4 sm:grid-cols-2">
            {[{ label: "Host", s: hostSig }, { label: "Student", s: studentSig }].map(({ label, s }) => (
              <div key={label} className="rounded-lg bg-zinc-50 p-4 ring-1 ring-zinc-200">
                <dt className="text-sm text-zinc-500">{label}</dt>
                <dd>
                  {s ? (
                    <>
                      <p translate="no" className="font-display text-lg italic">{s.typedName}</p>
                      <p className="text-sm text-zinc-600">Signed electronically on {when(s.signedAt)}</p>
                    </>
                  ) : (
                    <p className="text-zinc-600">Not signed</p>
                  )}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 break-all text-xs text-zinc-500">Fingerprint of the signed text (SHA-256): {ag.bodySha256}</p>
        </section>
      </article>

      {booking && (
        <section className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm print:hidden">
          <p>{role === "student" ? "Next, pay the first rent to confirm your booking." : "See the booking and its rent payments."}</p>
          <Link href={`/bookings/${booking.id}`} className="rounded-md bg-brand-600 px-4 py-2 font-semibold text-white hover:bg-brand-hover">
            {role === "student" ? "Go to Your Booking" : "Open the Booking"}
          </Link>
        </section>
      )}

      {!otherContact && contactsFrom && (
        <p className="mt-6 text-sm text-zinc-600 print:hidden">Phone numbers and emails are shared on {new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${contactsFrom}T00:00:00Z`))}, when the stay starts and the first rent is paid. Until then, talk through StudyNest messages.</p>
      )}
      {otherContact && (
        <section className="mt-6 rounded-2xl border border-brand-200 bg-brand-50 p-5 print:hidden">
          <h2 className="mb-1 font-semibold text-brand-900">{role === "host" ? "Your student's contact details" : role === "student" ? "Your host's contact details" : "Contact details"}</h2>
          <p translate="no" className="text-brand-900">{otherContact.email}{otherContact.phone ? ` · ${otherContact.phone}` : ""}</p>
        </section>
      )}

      {role === "student" && ag.status === "offered" && (
        <section id="sign" className="mt-6 rounded-2xl border border-zinc-200 bg-surface p-6 shadow-sm print:hidden">
          <h2 className="mb-2 text-lg font-semibold">Accept and Sign</h2>
          <form action={signAction} className="space-y-3">
            <input type="hidden" name="agreementId" value={ag.id} />
            <input type="hidden" name="sha256" value={ag.bodySha256} />
            <label className="block">
              <span className="mb-1 block text-sm font-medium">Type your full name</span>
              <input name="typedName" required maxLength={120} autoComplete="name" className="block w-full max-w-sm rounded-md border border-zinc-300 bg-surface px-3 py-2" />
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="consent" required className="mt-1" />
              <span>{CONSENT_TEXT}</span>
            </label>
            <button type="submit" className="rounded-md bg-brand-600 px-5 py-2.5 font-semibold text-white hover:bg-brand-hover">Sign and Accept the Room</button>
          </form>
          <form action={declineAction} className="mt-4">
            <input type="hidden" name="agreementId" value={ag.id} />
            <button type="submit" className="text-sm font-medium text-red-700 underline">Decline This Offer</button>
          </form>
        </section>
      )}

      {role === "host" && ag.status === "offered" && (
        <form action={withdrawOfferAction} className="mt-6 print:hidden">
          <input type="hidden" name="agreementId" value={ag.id} />
          <button type="submit" className="rounded-md px-4 py-2 text-sm font-medium text-red-700 ring-1 ring-inset ring-red-300 hover:bg-red-50">Withdraw This Offer</button>
        </form>
      )}
    </>
  );
}
