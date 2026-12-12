import Link from "next/link";
import { DateInput } from "@/components/date-input";
import { hasStudentPhoto } from "@/modules/students/student-photo";
import { Icon } from "@/components/app/icons";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/app/app-shell";
import { parseScheduleView, Schedule } from "@/components/bookings/schedule";
import { Alert } from "@/components/form";
import { getDb } from "@/db";
import { formatAud } from "@/lib/money";
import { siteConfig } from "@/lib/site";
import { requireUser } from "@/modules/auth/server";
import { bookingRef, getBooking, PLAN_LABEL, STATUS_LABEL } from "@/modules/bookings/bookings";
import { sydneyToday } from "@/modules/ledger/ledger";
import { eq } from "drizzle-orm";
import { agreements } from "@/db/schema";
import { earliestNoticeEnd, finishStays, ISSUE_LABEL, issuesForBooking, reviewOpen, reviewsForBooking } from "@/modules/stays/stays";
import { getPaymentDetails, methodsAvailable, METHOD_LABEL } from "@/modules/bookings/offline";
import { answerer, changesForBooking } from "@/modules/bookings/rates";
import { quoteForStudent, REFUND_STATUS_LABEL, refundsForBooking, RULE_LABEL } from "@/modules/bookings/refunds";
import { answerRefundAction, hostCancelAction, hostPaidRefundAction, retryRefundAction, staffRefundAction, studentCancelAction } from "../refund-actions";
import { answerChangeAction, confirmReceivedAction, proposeFeeAction, proposeRentAction, saysPaidAction, setMethodAction, withdrawChangeAction } from "../actions";
import { logRepairAction, updateRepairAction } from "../maintenance-actions";
import { CATEGORY_LABEL, requestsForBooking, responseTimes, STATUS_LABEL as REPAIR_STATUS, URGENCY_HINT, URGENCY_LABEL } from "@/modules/maintenance/maintenance";
import { cancelBookingAction, checkPaymentAction, declineReferenceAction, giveNoticeAction, raiseIssueAction, requestReferenceAction, reviewAction, setPayerAction, writeReferenceAction } from "../actions";
import { referenceForBooking, stayEnded } from "@/modules/stays/references";
import { aspectsFor } from "@/modules/stays/review-aspects";
import { RatingInput } from "@/components/rating-input";
import { BondSection } from "./bond-section";

const field = "block w-full max-w-sm rounded-md border border-zinc-300 bg-surface px-3 py-2";

const longDate = (iso: string) => new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

export default function BookingPage(props: PageProps<"/bookings/[id]">) {
  return (
    <Suspense fallback={<div aria-busy className="h-80 animate-pulse rounded-2xl bg-zinc-200/60" />}>
      <BookingView {...props} />
    </Suspense>
  );
}

async function BookingView({ params, searchParams }: PageProps<"/bookings/[id]">) {
  const me = await requireUser();
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  await finishStays(getDb());
  const data = await getBooking(getDb(), me, id);
  if (!data) notFound();
  const q = await searchParams;
  const { booking: b, charges, role } = data;
  const open = b.status === "awaiting_payment" || b.status === "confirmed";
  const pending = charges.find((c) => c.status === "due" && c.checkoutSessionId);
  const payLink = new URL(`/pay/${b.payToken}`, siteConfig().url).toString();
  const today = sydneyToday();
  const [{ noticeWeeks } = { noticeWeeks: 2 }] = await getDb().select({ noticeWeeks: agreements.noticeWeeks }).from(agreements).where(eq(agreements.id, b.agreementId));
  const side = role === "host" || role === "student" ? role : null;
  const myReviews = await reviewsForBooking(getDb(), b.id);
  const mine = myReviews.find((r) => r.authorRole === side);
  const reference = await referenceForBooking(getDb(), b.id);
  const theirs = myReviews.find((r) => r.authorRole !== side && r.publishAfter <= new Date() && !r.hiddenAt);
  const issues = await issuesForBooking(getDb(), me, b.id);
  const repairs = await requestsForBooking(getDb(), me, b.id);
  const canNotice = side && b.status === "confirmed" && !b.noticeAt && b.endsOn > today && b.startsOn <= today;
  const quote = role === "student" ? await quoteForStudent(getDb(), b) : null;
  const canHostCancel = role === "host" && b.status === "confirmed" && today < b.startsOn;
  const refunds = await refundsForBooking(getDb(), b.id);
  const refundable = data.paidCents - refunds.filter((r) => r.status !== "declined" && r.status !== "failed").reduce((sum, r) => sum + r.amountCents, 0);
  const earliest = earliestNoticeEnd(b, noticeWeeks, today);
  const details = role === "host" ? null : await getPaymentDetails(getDb(), b.hostId);
  const methods = methodsAvailable(details, data.hostCanTakePayments);
  const nextDue = charges.find((c) => c.status === "due");
  const offline = b.paymentMethod !== "card";
  const changes = await changesForBooking(getDb(), b.id);
  const pendingChanges = changes.filter((c) => c.status === "proposed");
  const studentPhoto = role !== "student" && b.status !== "cancelled" && (await hasStudentPhoto(getDb(), b.studentId));
  const back = role === "host" ? "/host/bookings" : role === "student" ? "/student/bookings" : "/admin/bookings";

  return (
    <>
      <Link href={back} className="mb-4 inline-block text-sm font-medium text-brand-700 underline">All bookings</Link>
      <PageHeader title={data.title} intro={`${[data.suburb, data.town].filter(Boolean).join(", ")} · Booking ${bookingRef(b.id)}`} />
      <div className="mb-6 space-y-3">
        {typeof q.error === "string" && <Alert>{q.error}</Alert>}
        {q.paid && <Alert tone="info">Payment received. Thank you.{b.status === "confirmed" && role === "student" ? " Your booking is confirmed." : ""}</Alert>}
        {q.pending && <Alert tone="info">Stripe hasn&apos;t confirmed that payment yet. If you finished paying, check again in a minute.</Alert>}
        {q.payer && <Alert tone="info">Saved.</Alert>}
        {q.method && <Alert tone="info">Payment method saved.</Alert>}
        {q.said && <Alert tone="info">Thanks. We&apos;ve asked your host to confirm when the money arrives.</Alert>}
        {q.received && <Alert tone="info">Payment confirmed. Your receipt and StudyNest&apos;s fee invoice are in Payments.</Alert>}
        {q.proposed && <Alert tone="info">Change sent. We&apos;ve emailed the other side to accept or decline it.</Alert>}
        {q.accepted && <Alert tone="info">Accepted. The new amount applies to rent not yet paid.</Alert>}
        {q.declined && <Alert tone="info">Declined. Nothing has changed.</Alert>}
        {q.withdrawn && <Alert tone="info">Withdrawn.</Alert>}
        {q.notice && <Alert tone="info">Notice given. The stay now ends on {longDate(b.endsOn)}, and later rent has been cancelled. We&apos;ve emailed the other person.</Alert>}
        {q.cancelled && <Alert tone="info">{refunds.length ? "Booking cancelled. Any refund is shown below, and we've emailed the other person." : "Booking cancelled. Nothing was charged."}</Alert>}
        {q.referenceAsked && <Alert tone="info">We&apos;ve asked your host for a reference. We&apos;ll email you when it&apos;s ready.</Alert>}
        {q.referenceSent && <Alert tone="info">Thanks. Your reference has been sent to the student.</Alert>}
        {q.referenceDeclined && <Alert tone="info">Okay. We&apos;ve let the student know you won&apos;t be writing one.</Alert>}
        {q.reviewed && <Alert tone="info">Thanks for your review. It will show once the other person has reviewed too, or 14 days after the stay.</Alert>}
        {q.repair && <Alert tone="info">Repair logged and sent to your host. They arrange and pay for repairs. If anyone is in danger, call 000.</Alert>}
        {q.repaired && <Alert tone="info">Status updated. We&apos;ve let the student know.</Alert>}
        {q.problem && <Alert tone="info">Thanks for telling us. Our team will be in touch. If anyone is in danger, call 000.</Alert>}
      </div>

      {role !== "student" && (
        <div className="mb-6 flex items-center gap-4 rounded-2xl border border-zinc-200 bg-surface p-4 shadow-sm">
          {studentPhoto ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/api/student-photos/${encodeURIComponent(b.studentId)}`} alt={`Photo of ${data.studentName}`} translate="no" className="size-14 shrink-0 rounded-full object-cover" />
          ) : (
            <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700" aria-hidden><Icon name="user" className="size-7" /></span>
          )}
          <div>
            <p className="text-sm text-zinc-500">Student</p>
            <p translate="no" className="font-semibold text-zinc-900">{data.studentName}</p>
          </div>
        </div>
      )}

      <p role="note" className="mb-6 rounded-xl border-2 border-amber-400 bg-amber-50 p-4 text-amber-950">
        <strong>Test mode.</strong> Payments use Stripe&apos;s test system, so no real money moves. Use Stripe&apos;s test card 4242 4242 4242 4242.
      </p>

      <dl className="mb-8 grid gap-4 rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-3">
        {[
          ["Status", STATUS_LABEL[b.status]],
          ["Stay", `${longDate(b.startsOn)} to ${longDate(b.endsOn)} (${b.weeks} weeks)`],
          ["Rent", `${formatAud(b.weeklyRentCents)} a week, ${formatAud(b.weeklyRentCents * b.weeks)} in total`],
          ["How rent is paid", `${PLAN_LABEL[b.plan]}, ${METHOD_LABEL[b.paymentMethod].toLowerCase()}`],
          ["Paid so far", formatAud(data.paidCents)],
          ["Still to pay", formatAud(data.owingCents)],
          ...(b.noticeAt ? [["Notice", `Given by the ${b.noticeBy}. Was due to end ${longDate(b.originalEndsOn!)}`]] : []),
          ["Who pays", b.payer === "organisation" ? `${b.payerName} (organisation)` : "The student"],
          ...(b.straNumber ? [["Short-term rental registration", b.straNumber]] : []),
        ].map(([k, v]) => (
          <div key={k}>
            <dt className="text-sm text-zinc-500">{k}</dt>
            <dd className="font-medium text-zinc-900">{v}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="pay-title" className="mb-8">
        <h2 id="pay-title" className="mb-3 text-lg font-semibold">Rent payments</h2>
        {role === "student" && open && !offline && !data.hostCanTakePayments && (
          <div className="mb-3"><Alert tone="info">Your host is still setting up payments with Stripe. You&apos;ll be able to pay here once they have.</Alert></div>
        )}
        <Schedule
          charges={charges}
          today={sydneyToday()}
          receiptHref={(c) => `/bookings/${b.id}/receipts/${c}`}
          payHref={role === "student" && open && !offline && data.hostCanTakePayments ? (c) => `/pay/start?booking=${b.id}&charge=${c}` : undefined}
          nav={{
            view: parseScheduleView(q.rents),
            page: Number(typeof q.rentsPage === "string" ? q.rentsPage : 1) || 1,
            href: (v, p) => `/bookings/${b.id}?rents=${v}${p > 1 ? `&rentsPage=${p}` : ""}#pay-title`,
            csvHref: `/bookings/${b.id}/payments.csv`,
          }}
        />
        {pending && (
          <form action={checkPaymentAction} className="mt-3">
            <input type="hidden" name="bookingId" value={b.id} />
            <input type="hidden" name="chargeId" value={pending.id} />
            <button type="submit" className="text-sm font-medium text-brand-700 underline">Paid Already? Check the Payment Again</button>
          </form>
        )}
        {offline && open && nextDue && role === "student" && (
          <div className="mt-3 rounded-lg bg-zinc-50 p-4 text-sm ring-1 ring-zinc-200">
            {b.paymentMethod === "bank_transfer" && details?.bsb ? (
              <p>Pay {formatAud(nextDue.amountCents)} by bank transfer to <strong translate="no">{details.accountName}</strong>, BSB <strong translate="no">{details.bsb}</strong>, account <strong translate="no">{details.accountNumber}</strong>. Use the reference <strong>{bookingRef(b.id)}</strong>.</p>
            ) : b.paymentMethod === "centrepay" && details?.centrepayReference ? (
              <p>Set up a Centrepay deduction (in your Centrelink online account or the Express Plus app) to your host&apos;s Centrepay reference <strong>{details.centrepayReference}</strong> for {formatAud(b.weeklyRentCents)} a week. Use the reference <strong>{bookingRef(b.id)}</strong>.</p>
            ) : (
              <p>Your host hasn&apos;t added their details for this method yet. Message them, or choose another way to pay.</p>
            )}
            {nextDue.studentSaysPaidAt ? (
              <p className="mt-2 text-zinc-700">You said you&apos;ve paid. Waiting for your host to confirm it arrived.</p>
            ) : (
              <form action={saysPaidAction} className="mt-3">
                <input type="hidden" name="bookingId" value={b.id} />
                <input type="hidden" name="chargeId" value={nextDue.id} />
                <button type="submit" className="rounded-md bg-brand-600 px-4 py-2 font-semibold text-white hover:bg-brand-hover">I&apos;ve Paid {formatAud(nextDue.amountCents)}</button>
              </form>
            )}
          </div>
        )}
        {offline && open && nextDue && (role === "host" || role === "staff") && (
          <form action={confirmReceivedAction} className="mt-3 flex flex-wrap items-end gap-3 rounded-lg bg-zinc-50 p-4 text-sm ring-1 ring-zinc-200">
            <input type="hidden" name="bookingId" value={b.id} />
            <input type="hidden" name="chargeId" value={nextDue.id} />
            <p className="basis-full">
              This student pays by {b.paymentMethod === "centrepay" ? "Centrepay" : "bank transfer"} straight to you.{nextDue.studentSaysPaidAt ? " They say they've paid the next amount." : ""} When {formatAud(nextDue.amountCents)} arrives, confirm it here. StudyNest will invoice you for its fee.
            </p>
            <label>
              <span className="mb-1 block font-medium">Date it arrived</span>
              <DateInput name="receivedOn" required max={today} defaultValue={today} className={field} />
            </label>
            <button type="submit" className="rounded-md bg-brand-600 px-4 py-2 font-semibold text-white hover:bg-brand-hover">Confirm {formatAud(nextDue.amountCents)} Received</button>
          </form>
        )}
        {role === "host" && <p className="mt-3 text-sm text-zinc-600">Rent goes straight to your Stripe account, less StudyNest&apos;s fee. Receipts are in <Link href="/host/payments" className="font-medium text-brand-700 underline">Payments</Link>.</p>}
      </section>

      {role === "student" && open && (
        <section id="method" aria-labelledby="method-title" className="mb-6 rounded-2xl border border-zinc-200 bg-surface p-6 shadow-sm">
          <h2 id="method-title" className="mb-1 text-lg font-semibold">How you&apos;ll pay</h2>
          <p className="mb-4 text-sm text-zinc-600">Card goes through StudyNest. Bank transfer and Centrepay go straight to your host, who confirms each payment. All are free for you.</p>
          <form action={setMethodAction} className="space-y-3">
            <input type="hidden" name="bookingId" value={b.id} />
            <fieldset className="space-y-2">
              <legend className="sr-only">Payment method</legend>
              {(["card", "bank_transfer", "centrepay"] as const).map((m) => (
                <label key={m} className={`flex items-center gap-2 ${methods[m] ? "" : "text-zinc-500"}`}>
                  <input type="radio" name="method" value={m} defaultChecked={b.paymentMethod === m} disabled={!methods[m]} />
                  {METHOD_LABEL[m]}{methods[m] ? "" : " (your host hasn't set this up)"}
                </label>
              ))}
            </fieldset>
            <button type="submit" className="rounded-md bg-brand-600 px-4 py-2 font-semibold text-white hover:bg-brand-hover">Save Payment Method</button>
          </form>
        </section>
      )}

      {role === "student" && open && (
        <section id="payer" aria-labelledby="payer-title" className="rounded-2xl border border-zinc-200 bg-surface p-6 shadow-sm">
          <h2 id="payer-title" className="mb-1 text-lg font-semibold">Is someone paying for you?</h2>
          <p className="mb-4 text-sm text-zinc-600">If your university, employer or a placement program pays your rent, tell us who, then send them the pay link. It shows the amounts and the town, not your personal details.</p>
          <form action={setPayerAction} className="space-y-3">
            <input type="hidden" name="bookingId" value={b.id} />
            <fieldset className="space-y-2">
              <legend className="sr-only">Who pays</legend>
              <label className="flex items-center gap-2"><input type="radio" name="payer" value="student" defaultChecked={b.payer === "student"} /> I pay</label>
              <label className="flex items-center gap-2"><input type="radio" name="payer" value="organisation" defaultChecked={b.payer === "organisation"} /> An organisation pays</label>
            </fieldset>
            <label className="block">
              <span className="mb-1 block text-sm font-medium">Organisation name (if an organisation pays)</span>
              <input name="payerName" maxLength={120} defaultValue={b.payerName ?? ""} className="block w-full max-w-sm rounded-md border border-zinc-300 bg-surface px-3 py-2" />
            </label>
            <button type="submit" className="rounded-md bg-brand-600 px-4 py-2 font-semibold text-white hover:bg-brand-hover">Save Who Pays</button>
          </form>
          {b.payer === "organisation" && (
            <div className="mt-5 rounded-lg bg-zinc-50 p-4 ring-1 ring-zinc-200">
              <p className="text-sm font-medium">Pay link for <span translate="no">{b.payerName}</span></p>
              <p className="mt-1 break-all font-mono text-sm">{payLink}</p>
              <p className="mt-1 text-sm text-zinc-600">Anyone with this link can pay the rent, so only send it to the organisation.</p>
            </div>
          )}
        </section>
      )}

      {open && (
        <section id="rates" aria-labelledby="rates-title" className="mt-6 rounded-2xl border border-zinc-200 bg-surface p-6 shadow-sm">
          <h2 id="rates-title" className="mb-1 text-lg font-semibold">Lower the rent{role === "staff" ? " or fee" : ""}</h2>
          <p className="mb-4 text-sm text-zinc-600">Rent can be lowered for the rest of the stay if you both agree. It can never be raised during a booking.</p>
          {pendingChanges.map((c) => (
            <div key={c.id} className="mb-4 rounded-lg bg-zinc-50 p-4 text-sm ring-1 ring-zinc-200">
              <p>
                {c.kind === "rent" ? `Rent from ${formatAud(c.fromValue)} to ${formatAud(c.toValue)} a week` : `StudyNest's fee from ${c.fromValue / 100}% to ${c.toValue / 100}%`}, from {longDate(c.effectiveFrom)}. Reason: {c.reason}
              </p>
              <div className="mt-2 flex flex-wrap gap-3">
                {answerer(c.kind, c.proposerRole, b) === me.id ? (
                  <>
                    <form action={answerChangeAction}><input type="hidden" name="bookingId" value={b.id} /><input type="hidden" name="changeId" value={c.id} /><input type="hidden" name="answer" value="accept" /><button type="submit" className="rounded-md bg-brand-600 px-3 py-1.5 font-semibold text-white hover:bg-brand-hover">Accept</button></form>
                    <form action={answerChangeAction}><input type="hidden" name="bookingId" value={b.id} /><input type="hidden" name="changeId" value={c.id} /><input type="hidden" name="answer" value="decline" /><button type="submit" className="rounded-md border border-zinc-300 px-3 py-1.5 font-semibold">Decline</button></form>
                  </>
                ) : c.proposedBy === me.id ? (
                  <form action={withdrawChangeAction}><input type="hidden" name="bookingId" value={b.id} /><input type="hidden" name="changeId" value={c.id} /><button type="submit" className="text-red-700 underline">Withdraw</button></form>
                ) : (
                  <p className="text-zinc-600">Waiting for an answer.</p>
                )}
              </div>
            </div>
          ))}
          {side && !pendingChanges.some((c) => c.kind === "rent") && (
            <form action={proposeRentAction} className="flex flex-wrap items-end gap-3 text-sm">
              <input type="hidden" name="bookingId" value={b.id} />
              <label>
                <span className="mb-1 block font-medium">New weekly rent ($)</span>
                <input name="rent" inputMode="decimal" required className="block w-32 rounded-md border border-zinc-300 bg-surface px-3 py-2" />
              </label>
              <label className="min-w-60 flex-1">
                <span className="mb-1 block font-medium">Why</span>
                <input name="reason" required minLength={5} maxLength={500} className="block w-full rounded-md border border-zinc-300 bg-surface px-3 py-2" />
              </label>
              <button type="submit" className="rounded-md border border-zinc-300 px-4 py-2 font-semibold hover:bg-zinc-50">Offer Lower Rent</button>
            </form>
          )}
          {role === "staff" && !pendingChanges.some((c) => c.kind === "fee") && (
            <form action={proposeFeeAction} className="mt-4 flex flex-wrap items-end gap-3 text-sm">
              <input type="hidden" name="bookingId" value={b.id} />
              <label>
                <span className="mb-1 block font-medium">New StudyNest fee (%)</span>
                <input name="percent" inputMode="decimal" required className="block w-28 rounded-md border border-zinc-300 bg-surface px-3 py-2" />
              </label>
              <label className="min-w-60 flex-1">
                <span className="mb-1 block font-medium">Why</span>
                <input name="reason" required minLength={5} maxLength={500} className="block w-full rounded-md border border-zinc-300 bg-surface px-3 py-2" />
              </label>
              <button type="submit" className="rounded-md border border-zinc-300 px-4 py-2 font-semibold hover:bg-zinc-50">Offer the Host a Lower Fee</button>
            </form>
          )}
        </section>
      )}

      {side && b.status === "awaiting_payment" && data.paidCents === 0 && (
        <form action={cancelBookingAction} className="mt-6">
          <input type="hidden" name="bookingId" value={b.id} />
          <button type="submit" className="text-sm font-medium text-red-700 underline">Cancel This Booking (Nothing Has Been Paid)</button>
        </form>
      )}

      {quote && (
        <section id="cancel" aria-labelledby="cancel-title" className="mt-6 rounded-2xl border border-zinc-200 bg-surface p-6 shadow-sm">
          <h2 id="cancel-title" className="mb-1 text-lg font-semibold">Cancel Booking</h2>
          <p className="mb-3 text-sm text-zinc-600">{quote.explain}</p>
          <dl className="mb-4 grid max-w-md grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm">
            <dt>You&apos;ve paid</dt>
            <dd className="text-right tabular-nums">{formatAud(quote.paidCents)}</dd>
            <dt>Host keeps</dt>
            <dd className="text-right tabular-nums">{formatAud(quote.keepCents)}</dd>
            <dt className="font-semibold">You get back</dt>
            <dd className="text-right font-semibold tabular-nums">{formatAud(quote.refundCents)}</dd>
          </dl>
          <p className="mb-4 text-sm text-zinc-600">
            {quote.offline
              ? "You paid your host directly, so your host pays the refund back to you and marks it paid here."
              : "Card refunds usually reach your account in 5 to 10 business days."}{" "}
            If the room isn&apos;t as described or isn&apos;t safe when you arrive, report a problem instead: you may be owed more.
          </p>
          <form action={studentCancelAction} className="space-y-3">
            <input type="hidden" name="bookingId" value={b.id} />
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="confirm" value="yes" required className="mt-1" />
              <span>I want to cancel this booking. I understand this can&apos;t be undone.</span>
            </label>
            <button type="submit" className="rounded-md border border-red-300 px-4 py-2 font-semibold text-red-700 hover:bg-red-50">Cancel Booking</button>
          </form>
        </section>
      )}

      {canHostCancel && (
        <section id="cancel" aria-labelledby="cancel-title" className="mt-6 rounded-2xl border border-zinc-200 bg-surface p-6 shadow-sm">
          <h2 id="cancel-title" className="mb-1 text-lg font-semibold">Cancel Booking</h2>
          <p className="mb-4 text-sm text-zinc-600">
            If you cancel, the student gets back everything they&apos;ve paid ({formatAud(refundable)}){offline ? ", which you pay back to them directly" : ""}. Your rooms pause until our team has checked in with you, and repeated cancellations can mean removal from StudyNest.
          </p>
          <form action={hostCancelAction} className="space-y-3">
            <input type="hidden" name="bookingId" value={b.id} />
            <label className="block">
              <span className="mb-1 block text-sm font-medium">Why are you cancelling? (the student sees this)</span>
              <textarea name="reason" required minLength={10} maxLength={500} rows={3} className={`${field} max-w-lg`} />
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="confirm" value="yes" required className="mt-1" />
              <span>I want to cancel this booking and refund the student in full.</span>
            </label>
            <button type="submit" className="rounded-md border border-red-300 px-4 py-2 font-semibold text-red-700 hover:bg-red-50">Cancel Booking</button>
          </form>
        </section>
      )}

      <BondSection bookingId={b.id} viewer={me} q={q} />

      {(refunds.length > 0 || (role === "staff" && refundable > 0)) && (
        <section id="refunds" aria-labelledby="refunds-title" className="mt-6 rounded-2xl border border-zinc-200 bg-surface p-6 shadow-sm">
          <h2 id="refunds-title" className="mb-3 text-lg font-semibold">Refunds</h2>
          {q.refund === "1" && <Alert tone="info">Refund on its way.</Alert>}
          {q.refund === "approval" && <Alert tone="info">That refund is over the approval limit, so another team member needs to approve it.</Alert>}
          {q.refund === "paid" && <Alert tone="info">Marked as paid back. The student has been told.</Alert>}
          {refunds.length > 0 && (
            <ul className="divide-y divide-zinc-200">
              {refunds.map((r) => (
                <li key={r.id} className="py-3 text-sm">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-medium">{formatAud(r.amountCents)} · {RULE_LABEL[r.rule]}</span>
                    <span className="text-zinc-600">{REFUND_STATUS_LABEL[r.status]}</span>
                  </div>
                  {r.rule === "staff" || r.rule === "host_cancelled" ? <p className="mt-1 text-zinc-600">{r.reason}</p> : null}
                  {r.status === "failed" && role === "staff" && r.failure && <p className="mt-1 text-red-700">{r.failure}</p>}
                  {r.status === "awaiting_host" && (role === "host" || role === "staff") && (
                    <form action={hostPaidRefundAction} className="mt-2 flex flex-wrap items-end gap-2">
                      <input type="hidden" name="bookingId" value={b.id} />
                      <input type="hidden" name="refundId" value={r.id} />
                      <label className="block">
                        <span className="mb-1 block text-xs font-medium">Date paid back</span>
                        <DateInput name="paidOn" required max={today} defaultValue={today} className="rounded-md border border-zinc-300 bg-surface px-2 py-1" />
                      </label>
                      <button type="submit" className="rounded-md bg-brand-600 px-3 py-1.5 font-semibold text-white hover:bg-brand-hover">Mark as Paid Back</button>
                    </form>
                  )}
                  {r.status === "needs_approval" && role === "staff" && (
                    <form action={answerRefundAction} className="mt-2 flex gap-2">
                      <input type="hidden" name="bookingId" value={b.id} />
                      <input type="hidden" name="refundId" value={r.id} />
                      <button type="submit" name="answer" value="approve" className="rounded-md bg-brand-600 px-3 py-1.5 font-semibold text-white hover:bg-brand-hover">Approve Refund</button>
                      <button type="submit" name="answer" value="decline" className="rounded-md border border-zinc-300 px-3 py-1.5 font-semibold">Decline</button>
                    </form>
                  )}
                  {(r.status === "failed" || r.status === "processing") && role === "staff" && (
                    <form action={retryRefundAction} className="mt-2">
                      <input type="hidden" name="bookingId" value={b.id} />
                      <input type="hidden" name="refundId" value={r.id} />
                      <button type="submit" className="rounded-md border border-zinc-300 px-3 py-1.5 font-semibold">Send Refund Again</button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          )}
          {role === "staff" && refundable > 0 && (
            <form action={staffRefundAction} className="mt-4 space-y-3 border-t border-zinc-200 pt-4">
              <input type="hidden" name="bookingId" value={b.id} />
              <p className="text-sm text-zinc-600">Up to {formatAud(refundable)} can still be refunded. Use this for problems on arrival, events outside anyone&apos;s control, or a re-let room.</p>
              <label className="block">
                <span className="mb-1 block text-sm font-medium">Amount (dollars)</span>
                <input name="amount" type="number" min="0.01" step="0.01" max={(refundable / 100).toFixed(2)} required className={field} />
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-medium">Reason (the student sees this)</span>
                <textarea name="reason" required minLength={10} maxLength={500} rows={2} className={`${field} max-w-lg`} />
              </label>
              <button type="submit" className="rounded-md bg-brand-600 px-4 py-2 font-semibold text-white hover:bg-brand-hover">Refund Student</button>
            </form>
          )}
        </section>
      )}

      {canNotice && (
        <section id="notice" aria-labelledby="notice-title" className="mt-6 rounded-2xl border border-zinc-200 bg-surface p-6 shadow-sm">
          <h2 id="notice-title" className="mb-1 text-lg font-semibold">End the stay early</h2>
          <p className="mb-4 text-sm text-zinc-600">The agreement needs {noticeWeeks} weeks&apos; notice. Stays end at the end of a rent week, so the earliest end date is {longDate(earliest)}. {b.plan === "upfront" ? "Every full week after the new end date is refunded." : "Rent after the new end date is cancelled."}</p>
          <form action={giveNoticeAction} className="space-y-3">
            <input type="hidden" name="bookingId" value={b.id} />
            <label className="block">
              <span className="mb-1 block text-sm font-medium">New end date</span>
              <DateInput name="endsOn" required min={earliest} max={b.endsOn} defaultValue={earliest} className={field} />
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="confirm" required className="mt-1" />
              <span>I&apos;m giving notice to end this stay. This is my written notice under the agreement.</span>
            </label>
            <button type="submit" className="rounded-md bg-brand-600 px-4 py-2 font-semibold text-white hover:bg-brand-hover">Give Notice</button>
          </form>
        </section>
      )}

      {side && (reviewOpen(b, today) || mine) && (
        <section id="review" aria-labelledby="review-title" className="mt-6 rounded-2xl border border-zinc-200 bg-surface p-6 shadow-sm">
          <h2 id="review-title" className="mb-1 text-lg font-semibold">{side === "student" ? "Review your stay" : "Review your student"}</h2>
          {mine ? (
            <div className="text-sm text-zinc-700">
              <p>You gave {mine.rating} out of 5: &ldquo;<span translate="no">{mine.body}</span>&rdquo;</p>
              {mine.aspects && (
                <p className="mt-1 text-zinc-600">
                  {Object.entries(aspectsFor(side)).filter(([k]) => mine.aspects?.[k]).map(([k, label]) => `${label} ${mine.aspects![k]}/5`).join(" · ")}
                </p>
              )}
            </div>
          ) : (
            <form action={reviewAction} className="space-y-4">
              <input type="hidden" name="bookingId" value={b.id} />
              <p className="text-sm text-zinc-600">{side === "student" ? "Other students will see your first name, ratings and words on the room's page." : "Only hosts this student applies to in future will see this."} Reviews show once you&apos;ve both written one, or 14 days after the stay.</p>
              <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 px-4 py-2">
                <RatingInput name="rating" label="Overall" />
                {Object.entries(aspectsFor(side)).map(([key, label]) => <RatingInput key={key} name={`aspect_${key}`} label={label} />)}
              </div>
              <label className="block">
                <span className="mb-1 block text-sm font-medium">Your review</span>
                <textarea name="body" required minLength={20} maxLength={1000} rows={4} className="block w-full rounded-xl border border-zinc-300 bg-surface px-3 py-2" />
              </label>
              <button type="submit" className="rounded-full bg-brand-600 px-5 py-2.5 font-semibold text-white hover:bg-brand-hover">Post Review</button>
            </form>
          )}
          {theirs && <p className="mt-3 text-sm text-zinc-700">Their review of you: {theirs.rating} out of 5, &ldquo;<span translate="no">{theirs.body}</span>&rdquo;</p>}
        </section>
      )}

      {side && stayEnded(b, today) && (
        <section id="reference" aria-labelledby="reference-title" className="mt-6 rounded-2xl border border-zinc-200 bg-surface p-6 shadow-sm">
          <h2 id="reference-title" className="mb-1 text-lg font-semibold">Reference letter</h2>
          {side === "student" ? (
            !reference ? (
              <form action={requestReferenceAction} className="space-y-3">
                <input type="hidden" name="bookingId" value={b.id} />
                <p className="text-sm text-zinc-600">Ask your host for a reference. Future hosts see it when you apply, and you can share a private link with anyone else, like a landlord or agent.</p>
                <button type="submit" className="rounded-full bg-brand-600 px-5 py-2.5 font-semibold text-white hover:bg-brand-hover">Ask for a Reference</button>
              </form>
            ) : reference.status === "requested" ? (
              <p className="text-sm text-zinc-700">You asked your host for a reference. We&apos;ll email you when they&apos;ve written it.</p>
            ) : reference.status === "declined" ? (
              <p className="text-sm text-zinc-700">Your host chose not to write a reference for this stay.</p>
            ) : (
              <p className="text-sm text-zinc-700">
                Your host wrote you a reference. <Link href="/student/references" className="font-semibold text-brand-700 underline">See and share it</Link>
              </p>
            )
          ) : !reference ? (
            <p className="text-sm text-zinc-600">If your student asks for a reference letter, you can write it here.</p>
          ) : reference.status === "requested" ? (
            <div className="space-y-4">
              <p className="text-sm text-zinc-700">Your student asked for a reference letter. Future hosts they apply to will see it, and they can share it with landlords or agents. Keep it factual and fair.</p>
              <form action={writeReferenceAction} className="space-y-4">
                <input type="hidden" name="bookingId" value={b.id} />
                <fieldset>
                  <legend className="mb-2 text-sm font-medium">Would you have them stay again?</legend>
                  <div className="flex gap-2">
                    {[["yes", "Yes"], ["no", "No"]].map(([v, t]) => (
                      <label key={v} className="flex cursor-pointer items-center gap-2 rounded-xl border border-zinc-200 px-4 py-2 has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50">
                        <input type="radio" name="wouldHostAgain" value={v} required className="accent-brand-600" /> {t}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">Your letter</span>
                  <textarea name="letter" required minLength={50} maxLength={2000} rows={6} placeholder="How long they stayed, what they were like to live with, how they kept the room, whether rent was on time…" className="block w-full rounded-xl border border-zinc-300 bg-surface px-3 py-2" />
                </label>
                <div className="flex flex-wrap gap-2">
                  <button type="submit" className="rounded-full bg-brand-600 px-5 py-2.5 font-semibold text-white hover:bg-brand-hover">Send Reference</button>
                </div>
              </form>
              <form action={declineReferenceAction}>
                <input type="hidden" name="bookingId" value={b.id} />
                <button type="submit" className="text-sm font-medium text-zinc-600 underline hover:text-zinc-900">I&apos;d Rather Not Write One</button>
              </form>
            </div>
          ) : (
            <p className="text-sm text-zinc-700">{reference.status === "written" ? "You wrote a reference for this student. Thank you." : "You chose not to write a reference."}</p>
          )}
        </section>
      )}

      {(repairs.length > 0 || (side === "student" && b.status === "confirmed")) && (
        <section id="repairs" aria-labelledby="repairs-title" className="mt-6 rounded-2xl border border-zinc-200 bg-surface p-6 shadow-sm">
          <h2 id="repairs-title" className="mb-1 text-lg font-semibold">Repairs and maintenance</h2>
          <p className="mb-4 text-sm text-zinc-600">
            {side === "host"
              ? "Your student logs repairs here. You arrange and pay for them, and update the status so they know where it's at. StudyNest can see these requests but doesn't manage repairs."
              : "Repairs are your host's responsibility. Log it here so your host has it in writing and can keep you updated. StudyNest can see these requests but isn't a property manager and doesn't arrange repairs."}
            {" "}<strong>For gas leaks, fire or danger, call 000 first.</strong>
          </p>
          {side === "student" && b.status === "confirmed" && (
            <form action={logRepairAction} className="mb-5 space-y-3">
              <input type="hidden" name="bookingId" value={b.id} />
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">What needs fixing?</span>
                  <select name="category" required defaultValue="" className={field}>
                    <option value="" disabled>Choose one</option>
                    {Object.entries(CATEGORY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </label>
                <fieldset>
                  <legend className="mb-1 block text-sm font-medium">How urgent?</legend>
                  <div className="space-y-1">
                    {(Object.keys(URGENCY_LABEL) as (keyof typeof URGENCY_LABEL)[]).map((k) => (
                      <label key={k} className="flex items-start gap-2 text-sm">
                        <input type="radio" name="urgency" value={k} required className="mt-1" />
                        <span><span className="font-medium">{URGENCY_LABEL[k]}</span> <span className="text-zinc-600">· {URGENCY_HINT[k]}</span></span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              </div>
              <label className="block">
                <span className="mb-1 block text-sm font-medium">Describe the problem</span>
                <textarea name="description" required minLength={10} maxLength={2000} rows={3} className="block w-full rounded-md border border-zinc-300 bg-surface px-3 py-2" />
              </label>
              <button type="submit" className="rounded-md bg-brand-600 px-4 py-2 font-semibold text-white hover:bg-brand-700">Send to My Host</button>
            </form>
          )}
          {repairs.length > 0 && (
            <ul className="space-y-3">
              {repairs.map((r) => {
                const t = responseTimes(r);
                return (
                  <li key={r.id} className="rounded-xl p-4 text-sm ring-1 ring-zinc-200">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium">{CATEGORY_LABEL[r.category]}</p>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${r.urgency === "urgent" ? "bg-red-50 text-red-800 ring-1 ring-red-200" : "bg-zinc-100 text-zinc-700"}`}>{URGENCY_LABEL[r.urgency]}</span>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${r.status === "resolved" ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200" : "bg-brand-50 text-brand-800 ring-1 ring-brand-200"}`}>{REPAIR_STATUS[r.status]}</span>
                      <span className="text-xs text-zinc-600">Logged {r.createdAt.toLocaleDateString("en-AU", { day: "numeric", month: "short", timeZone: "Australia/Sydney" })}{t.toFix !== null ? ` · fixed in ${t.toFix} days` : ""}</span>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-zinc-700">{r.description}</p>
                    {r.hostNote && <p className="mt-2 text-zinc-700"><span className="font-medium">Host:</span> {r.hostNote}</p>}
                    {side === "host" && r.status !== "resolved" && (
                      <form action={updateRepairAction} className="mt-3 flex flex-wrap items-end gap-2">
                        <input type="hidden" name="bookingId" value={b.id} />
                        <input type="hidden" name="requestId" value={r.id} />
                        <label className="block">
                          <span className="mb-1 block text-xs font-medium">Status</span>
                          <select name="status" required defaultValue={r.status === "open" ? "acknowledged" : r.status === "acknowledged" ? "in_progress" : "resolved"} className={field}>
                            {r.status === "open" && <option value="acknowledged">I&apos;ve seen it</option>}
                            {r.status !== "in_progress" && <option value="in_progress">Being fixed</option>}
                            <option value="resolved">Fixed</option>
                          </select>
                        </label>
                        <label className="block min-w-48 flex-1">
                          <span className="mb-1 block text-xs font-medium">Note for the student (optional)</span>
                          <input name="note" maxLength={1000} className={field} />
                        </label>
                        <button type="submit" className="rounded-md border border-zinc-300 px-3 py-2 font-semibold hover:bg-zinc-50">Update</button>
                      </form>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {side && (
        <section id="problem" aria-labelledby="problem-title" className="mt-6 rounded-2xl border border-zinc-200 bg-surface p-6 shadow-sm">
          <h2 id="problem-title" className="mb-1 text-lg font-semibold">Report a problem</h2>
          <p className="mb-4 text-sm text-zinc-600">Tell our team about payments, behaviour, safety or a listing that isn&apos;t as described. Repairs go to the host under Repairs and maintenance. <strong>If anyone is in danger, call 000 first.</strong></p>
          <form action={raiseIssueAction} className="space-y-3">
            <input type="hidden" name="bookingId" value={b.id} />
            <label className="block">
              <span className="mb-1 block text-sm font-medium">What is it about?</span>
              <select name="category" required defaultValue="" className={field}>
                <option value="" disabled>Choose one</option>
                {Object.entries(ISSUE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium">What happened?</span>
              <textarea name="description" required minLength={20} maxLength={2000} rows={4} className="block w-full rounded-md border border-zinc-300 bg-surface px-3 py-2" />
            </label>
            <button type="submit" className="rounded-md border border-zinc-300 px-4 py-2 font-semibold hover:bg-zinc-50">Send to StudyNest</button>
          </form>
        </section>
      )}

      {issues.length > 0 && (
        <section aria-labelledby="issues-title" className="mt-6">
          <h2 id="issues-title" className="mb-2 text-lg font-semibold">{role === "staff" ? "Problems reported" : "Problems you reported"}</h2>
          <ul className="space-y-2">
            {issues.map((i) => (
              <li key={i.id} className="rounded-lg bg-surface p-4 text-sm ring-1 ring-zinc-200">
                <p className="font-medium">{ISSUE_LABEL[i.category]} · {i.status === "open" ? "Open" : "Resolved"}</p>
                <p className="mt-1 whitespace-pre-wrap text-zinc-700">{i.description}</p>
                {i.resolution && <p className="mt-1 text-zinc-700">Our team: {i.resolution}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="mt-6 text-sm"><Link href={`/agreements/${b.agreementId}`} className="font-medium text-brand-700 underline">Read the signed agreement</Link></p>
    </>
  );
}
