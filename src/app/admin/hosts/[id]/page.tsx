import Link from "next/link";
import { AssignBox } from "../../tasks/task-ui";
import { DateInput } from "@/components/date-input";
import { formatAbn } from "@/lib/abn";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { getDb } from "@/db";
import { requireStaff } from "@/modules/auth/server";
import { getHostForReview } from "@/modules/hosts/onboarding";
import { HOST_KIND_SHORT, AUTHORITY, ID_DOCUMENTS, ID_METHODS, PROPERTY_TYPES, STATUS_INFO, statusTone } from "../../../host/labels";
import { getPayoutAccount, payoutState } from "@/modules/payouts/payouts";
import { getIdentitySession, identityState } from "@/modules/identity/identity";
import { checkHostIdentity, checkHostPayouts, recordHostIdentityCheck, reviewHostApplication } from "../../actions";
import { listBackgroundChecks, summariseChecks, type CheckSummary } from "@/modules/background-checks/background-checks";
import { correctLedgerEntry, decideHostPhoto, decideProof, recordNccOutcome, recordPoliceCheck, recordPoliceFee, refundPoliceFee, setRoomLimit, withdrawPoliceCheck } from "./host-actions";
import { KIND_LABEL, listHostEntries, sydneyToday, type LedgerRow } from "@/modules/ledger/ledger";
import { FEE_STATUS, longDate, signedAud } from "../../../host/payments/format";
import { hostPhotoState } from "@/modules/hosts/host-photo";
import { listProofsForStaff, PROOF_TYPE_LABEL, proofsAccepted } from "@/modules/hosts/property-proofs";
import { AdminPage, Badge, Notice, SmallButton, sydney } from "../../ui";
import { BrandLoader } from "@/components/brand-loader";

const STRIPE_ID_LABEL = {
  not_started: "not started",
  in_progress: "started on Stripe, not finished",
  processing: "Stripe is checking",
  retry: "the last attempt failed; the host can try again",
  needs_staff: "verified by Stripe but didn't match",
  passed: "passed",
} as const;

const PAYOUT_LABEL = {
  not_started: "The host hasn't started payout setup.",
  in_progress: "Started with Stripe, not finished.",
  reviewing: "Details sent; Stripe is checking them.",
  action_needed: "Details sent; Stripe needs more before rent can be paid.",
  ready: "Ready to receive rent.",
} as const;

const yesNo = (v: boolean | null | undefined) => (v == null ? "—" : v ? "Yes" : "No");
const box = "rounded-xl border border-zinc-200 bg-surface p-6";
const input = "block w-full rounded-md border border-zinc-300 px-3 py-2 text-base";

function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-zinc-500">{label}</dt>
      <dd className="whitespace-pre-wrap">{children ?? "—"}</dd>
    </div>
  );
}

export default function HostReviewPage(props: PageProps<"/admin/hosts/[id]">) {
  return (
    <AdminPage title="Host" actions={<Link href="/admin/hosts" className="text-sm text-brand-700 underline">Back to hosts</Link>}>
      <Suspense fallback={<BrandLoader />}>
        <Detail {...props} />
      </Suspense>
    </AdminPage>
  );
}

async function Detail({ params, searchParams }: PageProps<"/admin/hosts/[id]">) {
  const me = await requireStaff("hosts");
  const userId = decodeURIComponent((await params).id);
  const db = getDb();
  const h = await getHostForReview(db, userId);
  if (!h || !h.host) notFound();
  const [payout, idSession, checks, money, proofs] = await Promise.all([
    getPayoutAccount(db, userId),
    getIdentitySession(db, userId),
    listBackgroundChecks(db, userId),
    listHostEntries(db, userId),
    listProofsForStaff(db, userId),
  ]);
  const docsOk = proofsAccepted(h.proofs);
  const checkSummary = summariseChecks(checks, h.host?.adultsInHome ?? null);
  const idState = identityState(idSession);
  const p = h.host;
  const isSelf = userId === me.id;
  return (
    <div className="max-w-3xl space-y-6">
      <Notice searchParams={await searchParams} />
      <div className={box}>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Badge tone={statusTone(h.status)}>{STATUS_INFO[h.status].label}</Badge>
          <span className="text-sm text-zinc-500">
            Signed up {sydney(h.signedUpAt, false)}{p.submittedAt ? ` · sent ${sydney(p.submittedAt)}` : ""}
          </span>
        </div>
        <h2 className="mb-3 font-semibold">About</h2>
        <HostPhoto userId={userId} state={hostPhotoState(p)} isSelf={isSelf} />
        <dl className="mb-6 grid gap-3 sm:grid-cols-2">
          <Item label="Hosting as">{HOST_KIND_SHORT[p.kind]}{p.organisationName ? `: ${p.organisationName}` : ""}</Item>
          {p.organisationAbn && (
            <Item label="Organisation ABN">
              {formatAbn(p.organisationAbn)}{" · "}
              <a className="text-brand-700 underline" href={`https://abr.business.gov.au/ABN/View?abn=${p.organisationAbn}`} target="_blank" rel="noreferrer">
                Check on ABN Lookup<span className="sr-only"> (opens in a new tab)</span>
              </a>
            </Item>
          )}
          <Item label="Name on account">{h.name}</Item>
          <Item label="Legal name">{[h.personal.givenName, h.personal.familyName].filter(Boolean).join(" ") || null}</Item>
          <Item label="Email"><a className="text-brand-700 underline" href={`mailto:${h.email}`}>{h.email}</a></Item>
          <Item label="Phone">{h.personal.phone ? <a className="text-brand-700 underline" href={`tel:${h.personal.phone}`}>{h.personal.phone}</a> : null}</Item>
          <Item label="Where">{[p.suburb, p.town, p.postcode].filter(Boolean).join(", ") || null}</Item>
        </dl>
        <Item label="Introduction">{p.about}</Item>
        <form action={setRoomLimit} className="mt-4 flex flex-wrap items-end gap-3 rounded-lg bg-zinc-50 p-4 text-sm ring-1 ring-zinc-200">
          <input type="hidden" name="userId" value={userId} />
          <label className="block">
            <span className="mb-1 block font-medium">Room limit for this host</span>
            <input name="roomLimit" inputMode="numeric" defaultValue={p.roomLimit ?? ""} placeholder="Platform limit" className="w-36 rounded-md border border-zinc-300 bg-white px-3 py-2" />
          </label>
          <label className="block min-w-60 flex-1">
            <span className="mb-1 block font-medium">Why (registration checked)</span>
            <input name="reason" maxLength={300} className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2" />
          </label>
          <button type="submit" className="rounded-md bg-brand-600 px-4 py-2 font-semibold text-white hover:bg-brand-hover">Save Limit</button>
          <p className="basis-full text-zinc-600">Only raise it for an organisation after checking its boarding house registration or equivalent. Blank uses the platform limit.</p>
        </form>

        <h2 className="mt-6 mb-3 font-semibold">Home and Household</h2>
        <dl className="grid gap-3 sm:grid-cols-2">
          <Item label="Type of home">{p.propertyType ? PROPERTY_TYPES[p.propertyType] : null}</Item>
          <Item label="Adults / children">{p.adultsInHome ?? "—"} / {p.childrenInHome ?? "—"}</Item>
          <Item label="Pets">{p.petsInHome ?? "None listed"}</Item>
          <Item label="Smoking inside">{yesNo(p.smokingInHome)}</Item>
        </dl>

        <h2 className="mt-6 mb-3 font-semibold">Permission and Safety</h2>
        <dl className="grid gap-3 sm:grid-cols-2">
          <Item label="Permission">{p.authority ? AUTHORITY[p.authority] : null}</Item>
          <Item label="Confirmed">{p.authorityConfirmedAt ? sydney(p.authorityConfirmedAt) : null}</Item>
          <Item label="Smoke alarms working">{yesNo(p.smokeAlarmsWorking)}</Item>
          <Item label="Bedroom exit safe">{yesNo(p.bedroomExitSafe)}</Item>
          <Item label="No known hazards">{yesNo(p.noKnownHazards)}</Item>
          <Item label="Insurance checked">{yesNo(p.insuranceChecked)}</Item>
        </dl>
        {p.safetyNotes && <div className="mt-3"><Item label="Safety notes">{p.safetyNotes}</Item></div>}
      </div>

      <div className={box}>
        <h2 className="mb-1 font-semibold">Documents: Right to Host</h2>
        <p className="mb-4 text-sm text-zinc-600">
          Open each document, check the name and address match this host, then record the outcome. The file is deleted as
          soon as you do; we keep only its type, the outcome, the date and who checked. Don&apos;t download, screenshot or copy
          numbers from it.
        </p>
        <ul className="mb-4 space-y-1 text-sm">
          {h.proofs.length === 0 && <li className="text-zinc-500">The host hasn&apos;t chosen how they&apos;re allowed to host yet.</li>}
          {h.proofs.map((g) => (
            <li key={g.key}>
              <Badge tone={g.state === "accepted" ? "brand" : g.state === "waiting" ? "amber" : g.state === "rejected" ? "red" : "grey"}>
                {g.state === "accepted" ? "Accepted" : g.state === "waiting" ? "To check" : g.state === "rejected" ? "Not accepted" : "Not sent"}
              </Badge>{" "}
              {g.title}
            </li>
          ))}
        </ul>
        {proofs.length > 0 && (
          <ul className="space-y-3 text-sm">
            {proofs.map((d) => (
              <li key={d.id} className="rounded-md border border-zinc-200 p-3">
                <p>
                  <strong>{PROOF_TYPE_LABEL[d.documentType]}</strong> · sent {sydney(d.uploadedAt)}
                  {d.status !== "pending" && (
                    <> · {d.status === "accepted" ? "accepted" : "not accepted"} by {d.reviewedBy ?? "a former team member"}{d.reviewedAt ? ` ${sydney(d.reviewedAt)}` : ""}, file deleted</>
                  )}
                </p>
                {d.reviewNote && <p className="mt-1 text-zinc-600">Note: {d.reviewNote}</p>}
                {d.status === "pending" && !isSelf && (
                  <>
                    <p className="mt-2">
                      {/* Opens in a new tab so the check form stays here. Staff-only route; the file is never public. */}
                      <a href={`/api/host-proofs/${d.id}`} target="_blank" rel="noopener noreferrer" className="text-brand-700 underline">
                        Open document ({d.contentType === "application/pdf" ? "PDF" : "image"}, {Math.max(1, Math.round(d.sizeBytes / 1024))} KB)
                      </a>
                    </p>
                    <form action={decideProof} className="mt-2 flex flex-wrap items-end gap-2">
                      <input type="hidden" name="userId" value={userId} />
                      <input type="hidden" name="proofId" value={d.id} />
                      <label className="min-w-56 flex-1 text-sm">Note to the host (needed if not accepted; no numbers)
                        <input name="note" maxLength={300} className={input} />
                      </label>
                      <button name="decision" value="accept" className="rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-hover">
                        Accept
                      </button>
                      <button name="decision" value="reject" className="rounded-md px-3 py-1.5 text-sm font-medium text-red-700 ring-1 ring-inset ring-red-300 hover:bg-red-50">
                        Not Accepted
                      </button>
                    </form>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {h.organisation ? (
        <div className={box}>
          <h2 className="mb-1 font-semibold">Organisation Check</h2>
          <p className="text-sm text-zinc-600">
            Organisations don&apos;t do a personal photo ID check. Before approving, check the ABN on ABN Lookup is active and
            matches the organisation&apos;s name, then accept its registration, the letter authorising this person, and its
            proof that it may let the rooms (in Documents above).
          </p>
        </div>
      ) : (
      <div className={box}>
        <h2 className="mb-1 font-semibold">Photo ID Check</h2>
        <p className="mb-4 text-sm text-zinc-600">
          People hosting in their own name must pass Stripe&apos;s photo ID and selfie check before approval. You only record a
          check yourself when Stripe verified a real adult ID but the name didn&apos;t match the account (for example a
          nickname or a new surname): confirm it on a video call. Never save a copy, screenshot or ID number.
        </p>
        {idSession && idState !== "passed" && (
          <div className="mb-4 rounded-md bg-zinc-50 p-3 text-sm">
            <p className="mb-2">
              <strong>Stripe Identity:</strong> {STRIPE_ID_LABEL[idState]}
              {idSession.checkedAt ? ` · checked ${sydney(idSession.checkedAt)}` : ""}
            </p>
            {idState === "needs_staff" && (
              <p className="mb-2 text-amber-900">
                {idSession.nameMatches === false && "The name on the ID didn't match the account's legal name. "}
                {idSession.adult === false && "The ID shows the host is under 18. "}
                Check on a video call before approving.
              </p>
            )}
            {(idState === "processing" || idState === "in_progress") && (
              <form action={checkHostIdentity}>
                <input type="hidden" name="userId" value={userId} />
                <SmallButton>Check with Stripe</SmallButton>
              </form>
            )}
          </div>
        )}
        {h.identityChecks.length > 0 && (
          <ul className="mb-4 space-y-2">
            {h.identityChecks.map((c) => (
              <li key={c.id} className="rounded-md bg-brand-50 p-3 text-sm text-brand-900">
                {c.method === "stripe_identity" ? (
                  <>✓ Photo ID and live selfie verified by Stripe Identity, name and age matched, {sydney(c.checkedAt)}</>
                ) : (
                  <>
                    ✓ {c.documentType ? ID_DOCUMENTS[c.documentType] : "Photo ID"} seen by {c.checkedBy ?? "a former team member"} (
                    {ID_METHODS[c.method].toLowerCase()}), {sydney(c.checkedAt)}
                  </>
                )}
                {c.note && <span className="block text-zinc-700">{c.note}</span>}
              </li>
            ))}
          </ul>
        )}
        {isSelf ? (
          <p className="text-sm text-zinc-600">Someone else must check your own ID.</p>
        ) : idState !== "needs_staff" || idSession?.adult === false ? null : (
          <form action={recordHostIdentityCheck} className="grid gap-4 sm:grid-cols-2">
            <input type="hidden" name="userId" value={userId} />
            <label className="block text-sm font-medium">How
              <select name="method" className={input} defaultValue="video_call">
                {Object.entries(ID_METHODS).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
              </select>
            </label>
            <label className="block text-sm font-medium">ID seen
              <select name="documentType" className={input} defaultValue="">
                <option value="" disabled>Choose one</option>
                {Object.entries(ID_DOCUMENTS).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
              </select>
            </label>
            <label className="flex items-start gap-2 text-sm sm:col-span-2"><input type="checkbox" name="nameMatches" className="mt-1" /> The name on the ID matches the account&apos;s legal name.</label>
            <label className="flex items-start gap-2 text-sm sm:col-span-2"><input type="checkbox" name="photoMatches" className="mt-1" /> The photo matches the person I saw.</label>
            <label className="block text-sm font-medium sm:col-span-2">Note (optional, no ID numbers)
              <input name="note" maxLength={500} className={input} />
            </label>
            <div><SmallButton>Record ID Check</SmallButton></div>
          </form>
        )}
      </div>
      )}

      <div className={box}>
        <h2 className="mb-1 font-semibold">Police Checks</h2>
        <p className="mb-3 text-sm text-zinc-600">
          The host (the person students sign with) needs a current clear National Police Check before any room goes live.
          Only the host is checked. Record what you saw on the host&apos;s certificate. Never keep a copy or its reference
          number. A check counts for 3 years from its date.
        </p>
        <p className="mb-4"><CheckBadge s={checkSummary} /></p>
        {checks.length > 0 && (
          <ul className="mb-4 space-y-2 text-sm">
            {checks.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-zinc-50 p-3">
                <span>
                  <strong>{c.subjectName}</strong> {c.subjectIsHost ? "(host)" : "(another adult, not counted)"} ·{" "}
                  {c.status === "clear" ? "Clear" : c.status === "needs_review" ? "Needs review" : c.status === "requested" ? "Requested" : "In progress"}
                  {c.checkedOn ? ` · dated ${c.checkedOn}` : ""}
                  {c.expiresOn ? ` · valid until ${c.expiresOn}` : ""}
                  {c.provider === "national_crime_check" && (
                    <span className="block text-zinc-700">
                      National Crime Check #{c.externalRef}{c.providerStatus ? ` · NCC says: ${c.providerStatus}` : ""}
                      {c.resultReadyAt ? " · Result ready: read it in NCC's dashboard and record the outcome below." : ""}
                    </span>
                  )}
                  {c.note && <span className="block text-zinc-700">{c.note}</span>}
                  {c.provider === "national_crime_check" && (c.status === "requested" || c.status === "in_progress") && !isSelf && (
                    <form action={recordNccOutcome} className="mt-2 flex flex-wrap items-end gap-2">
                      <input type="hidden" name="userId" value={userId} />
                      <input type="hidden" name="checkId" value={c.id} />
                      <label className="block text-xs font-medium">Result date
                        <DateInput name="checkedOn" required className={input} />
                      </label>
                      <label className="block text-xs font-medium">Outcome
                        <select name="outcome" className={input} defaultValue="">
                          <option value="" disabled>Choose one</option>
                          <option value="clear">No disclosable court outcomes (clear)</option>
                          <option value="needs_review">Has disclosable outcomes (needs review)</option>
                        </select>
                      </label>
                      <label className="block text-xs font-medium">Note (if it needs review)
                        <input name="note" maxLength={500} className={input} />
                      </label>
                      <SmallButton>Record Outcome</SmallButton>
                    </form>
                  )}
                </span>
                {!isSelf && (
                  <form action={withdrawPoliceCheck}>
                    <input type="hidden" name="userId" value={userId} />
                    <input type="hidden" name="checkId" value={c.id} />
                    <SmallButton danger>Withdraw<span className="sr-only"> check for {c.subjectName}</span></SmallButton>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
        {isSelf ? (
          <p className="text-sm text-zinc-600">Someone else must record your own police check.</p>
        ) : (
          <form action={recordPoliceCheck} className="grid gap-4 sm:grid-cols-2">
            <input type="hidden" name="userId" value={userId} />
            {/* Only the host is checked (D-044), so the check is always recorded against them. */}
            <input type="hidden" name="subjectIsHost" value="yes" />
            <label className="block text-sm font-medium">Host&apos;s full name on the certificate
              <input name="subjectName" required minLength={2} maxLength={120} defaultValue={[h.personal.givenName, h.personal.familyName].filter(Boolean).join(" ")} className={input} />
            </label>
            <label className="block text-sm font-medium">Date on the certificate
              <DateInput name="checkedOn" required className={input} />
            </label>
            <label className="block text-sm font-medium">Outcome
              <select name="outcome" className={input} defaultValue="">
                <option value="" disabled>Choose one</option>
                <option value="clear">No disclosable court outcomes (clear)</option>
                <option value="needs_review">Has disclosable outcomes (needs review)</option>
              </select>
            </label>
            <label className="block text-sm font-medium sm:col-span-2">Note (needed if it needs review; no certificate details)
              <input name="note" maxLength={500} className={input} />
            </label>
            <div><SmallButton>Record Police Check</SmallButton></div>
          </form>
        )}
      </div>

      <Money userId={userId} rows={money} isSelf={isSelf} />

      {h.status === "approved" && (
        <div className={box}>
          <h2 className="mb-1 font-semibold">Payouts (Stripe, Test Mode)</h2>
          <p className="mb-4 text-sm text-zinc-600">
            {PAYOUT_LABEL[payoutState(payout)]}
            {payout?.statusCheckedAt ? ` · checked ${sydney(payout.statusCheckedAt)}` : ""}
            {payout && payout.requirementsDue > 0 ? ` · Stripe needs ${payout.requirementsDue} more detail${payout.requirementsDue === 1 ? "" : "s"}` : ""}
          </p>
          {payout && (
            <form action={checkHostPayouts}>
              <input type="hidden" name="userId" value={userId} />
              <SmallButton>Check with Stripe</SmallButton>
            </form>
          )}
        </div>
      )}

      {h.status === "submitted" && !isSelf && (
        <form action={reviewHostApplication} className={box}>
          <h2 className="mb-1 font-semibold">Decision</h2>
          <p className="mb-4 text-sm text-zinc-600">The host is emailed your decision and any note.</p>
          <input type="hidden" name="userId" value={userId} />
          <label className="mb-4 block text-sm font-medium">Note to the host (needed to ask for changes or decline)
            <textarea name="note" rows={3} maxLength={2000} className={input} />
          </label>
          <div className="flex flex-wrap gap-2">
            <button name="decision" value="approve" disabled={!h.identityOk || !docsOk} className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50">
              Approve
            </button>
            <button name="decision" value="request_changes" className="rounded-md px-4 py-2 text-sm font-medium text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">
              Ask for Changes
            </button>
            <button name="decision" value="decline" className="rounded-md px-4 py-2 text-sm font-medium text-red-700 ring-1 ring-red-300 hover:bg-red-50">
              Decline
            </button>
          </div>
          {!h.identityOk && <p className="mt-2 text-sm text-zinc-500">The host needs to pass the Stripe photo ID check before approving.</p>}
          {!docsOk && <p className="mt-2 text-sm text-zinc-500">Accept the host&apos;s documents before approving.</p>}
        </form>
      )}
      <AssignBox kind="host" refId={userId} me={me} title={`Host: ${h.name}`} />
    </div>
  );
}

function Money({ userId, rows, isSelf }: { userId: string; rows: LedgerRow[]; isSelf: boolean }) {
  const today = sydneyToday();
  return (
    <div className={box}>
      <h2 className="mb-1 font-semibold">Money</h2>
      <p className="mb-4 text-sm text-zinc-600">
        Fees the host paid and refunds we made. Each line gets a numbered receipt the host sees under Payments. Entries
        can&apos;t be edited: cancel a mistake with a correction, then record it again.
      </p>
      {rows.length > 0 && (
        <ul className="mb-5 divide-y divide-zinc-100 rounded-md border border-zinc-200">
          {[...rows].reverse().map((r) => (
            <li key={r.id} className={`flex flex-wrap items-start justify-between gap-3 p-3 text-sm ${r.cancelledBy ? "text-zinc-400" : ""}`}>
              <span>
                <Link href={`/host/payments/documents/${r.id}`} className="font-medium text-brand-700 underline">{r.documentNumber}</Link>
                {" · "}{longDate(r.occurredOn)} · {KIND_LABEL[r.kind]} · <span className="tabular-nums">{signedAud(r.signedCents)}</span>
                {r.feeStatus && <span className="ml-2"><Badge tone={r.feeStatus === "held" ? "amber" : r.feeStatus === "refunded" ? "brand" : "grey"}>{r.feeStatus === "held" ? "Refund due after first hosting" : FEE_STATUS[r.feeStatus].label}</Badge></span>}
                <span className="block text-zinc-600">{r.description}{r.paymentMethod ? ` · ${r.paymentMethod}` : ""}</span>
                {r.cancelledBy && <span className="block text-xs">Cancelled by {r.cancelledBy}</span>}
              </span>
              {!isSelf && !r.cancelledBy && r.kind !== "correction" && (
                <span className="flex flex-col items-end gap-2">
                  {r.feeStatus === "held" && (
                    <details>
                      <summary className="cursor-pointer text-sm font-medium text-brand-700">Record refund</summary>
                      <form action={refundPoliceFee} className="mt-2 grid gap-2">
                        <input type="hidden" name="userId" value={userId} />
                        <input type="hidden" name="entryId" value={r.id} />
                        <label className="text-xs font-medium">Date refunded
                          <DateInput name="occurredOn" required max={today} defaultValue={today} className={input} />
                        </label>
                        <label className="text-xs font-medium">How
                          <input name="paymentMethod" required minLength={2} maxLength={60} placeholder="Added to payout" className={input} />
                        </label>
                        <SmallButton>Record Refund of {formatAudPlain(r.amountCents)}</SmallButton>
                      </form>
                    </details>
                  )}
                  {r.feeStatus !== "refunded" && (
                    <details>
                      <summary className="cursor-pointer text-sm text-red-700">Cancel (mistake)</summary>
                      <form action={correctLedgerEntry} className="mt-2 grid gap-2">
                        <input type="hidden" name="userId" value={userId} />
                        <input type="hidden" name="entryId" value={r.id} />
                        <label className="text-xs font-medium">What was wrong
                          <input name="reason" required minLength={5} maxLength={150} className={input} />
                        </label>
                        <SmallButton danger>Cancel {r.documentNumber}</SmallButton>
                      </form>
                    </details>
                  )}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {isSelf ? (
        <p className="text-sm text-zinc-600">Someone else must record payments on your own account.</p>
      ) : (
        <form action={recordPoliceFee} className="grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="userId" value={userId} />
          <p className="text-sm font-medium sm:col-span-2">Record a police check fee the host paid</p>
          <label className="block text-sm font-medium">Amount (dollars)
            <input name="amount" required inputMode="decimal" placeholder="59.90" className={input} />
          </label>
          <label className="block text-sm font-medium">Number of people checked
            <input type="number" name="people" min={1} max={8} defaultValue={1} required className={input} />
          </label>
          <label className="block text-sm font-medium">Date paid
            <DateInput name="occurredOn" required max={today} defaultValue={today} className={input} />
          </label>
          <label className="block text-sm font-medium">How it was paid
            <input name="paymentMethod" required minLength={2} maxLength={60} placeholder="Card, bank transfer" className={input} />
          </label>
          <div><SmallButton>Record Fee</SmallButton></div>
        </form>
      )}
    </div>
  );
}

const formatAudPlain = (cents: number) => signedAud(cents).slice(1);

function CheckBadge({ s }: { s: CheckSummary }) {
  if (s.state === "clear") {
    return <Badge tone={s.expiringSoon ? "amber" : "brand"}>Host&apos;s check clear until {s.until}{s.expiringSoon ? " (renew soon)" : ""}</Badge>;
  }
  if (s.state === "needs_review") return <Badge tone="red">A check needs review: rooms can&apos;t go live</Badge>;
  return (
    <Badge tone="amber">
      {s.pending ? "Host's check in progress" : "Host's check needed"}{s.expiredOn ? ` · the last one expired ${s.expiredOn}` : ""}: rooms can&apos;t go live yet
    </Badge>
  );
}

function HostPhoto({ userId, state, isSelf }: { userId: string; state: "none" | "pending" | "approved"; isSelf: boolean }) {
  if (state === "none") return <p className="mb-4 text-sm text-zinc-500">No profile photo yet.</p>;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-4">
      {/* Plain img: private photo served by our own checked route. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/api/host-photos/${encodeURIComponent(userId)}`} alt="Host's profile photo" className="size-24 rounded-full object-cover" />
      <div>
        <p className="mb-2 text-sm">
          {state === "approved" ? <Badge tone="brand">Photo approved</Badge> : <Badge tone="amber">Photo waiting for a check</Badge>}
        </p>
        {!isSelf && (
          <div className="flex flex-wrap gap-2">
            {state === "pending" && (
              <form action={decideHostPhoto}>
                <input type="hidden" name="userId" value={userId} />
                <input type="hidden" name="decision" value="approve" />
                <SmallButton>Approve Photo</SmallButton>
              </form>
            )}
            <form action={decideHostPhoto}>
              <input type="hidden" name="userId" value={userId} />
              <input type="hidden" name="decision" value="reject" />
              <SmallButton danger>Remove Photo</SmallButton>
            </form>
          </div>
        )}
        <p className="mt-2 text-xs text-zinc-500">Approve a clear, friendly photo of the host&apos;s face. Remove anything else.</p>
      </div>
    </div>
  );
}
