import Link from "next/link";
import { Suspense } from "react";
import { PageHeader, Panel } from "@/components/app/app-shell";
import { Icon } from "@/components/app/icons";
import { Alert } from "@/components/form";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { listVerifications, STUDENT_DOC_LABEL, verificationState } from "@/modules/students/verification";
import { checkStudentCode, removeStudentDoc, sendStudentCode } from "./actions";
import { StudentDocUploader } from "./uploader";
import { BrandLoader } from "@/components/brand-loader";

const field = "block w-full rounded-md border border-zinc-300 bg-surface px-3 py-2 text-base outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600";
const primary = "rounded-md bg-brand-600 px-5 py-2.5 font-medium text-white hover:bg-brand-hover";
const longDate = (d: Date) => new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "long", year: "numeric", timeZone: "Australia/Sydney" }).format(d);

export default function VerifyPage(props: PageProps<"/student/verify">) {
  return (
    <Suspense fallback={<BrandLoader />}>
      <Verify {...props} />
    </Suspense>
  );
}

async function Verify({ searchParams }: PageProps<"/student/verify">) {
  const me = await requireUser({ roles: ["student"] });
  const params = await searchParams;
  const one = (k: string) => (typeof params[k] === "string" ? (params[k] as string) : "");
  const rows = await listVerifications(getDb(), me.id);
  const state = verificationState(rows);
  const pendingDocs = rows.filter((r) => r.method === "document" && r.status === "pending");
  const lastRejected = rows.find((r) => r.method === "document" && r.status === "rejected");
  const sentTo = one("sent");
  const showRenew = state.state === "unverified" || state.renewSoon;

  return (
    <>
      <Link href="/student" className="text-sm text-brand-700 underline">Back to your profile</Link>
      <PageHeader
        title="Show You're a Student"
        intro="StudyNest is for students. Hosts see a “Student verified” badge when you apply. It lasts 12 months, then you confirm again."
      />
      <div className="mb-6 space-y-3">
        {one("error") && <Alert>{one("error")}</Alert>}
        {one("verified") && <Alert tone="info">Done. You&apos;re a verified student.</Alert>}
        {one("removed") && <Alert tone="info">Document removed and deleted.</Alert>}
      </div>

      <Panel className="mb-6" title="Your Status" icon="shield">
        {state.state === "verified" ? (
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white"><Icon name="check" /></span>
            <div>
              <p className="font-semibold">Student verified</p>
              <p className="text-sm text-zinc-600">
                {state.method === "institution_email" ? "By your institution email" : "By a document our team checked"} on {longDate(state.verifiedAt)}. Valid until {longDate(state.expiresAt)}.
              </p>
              {state.renewSoon && <p className="mt-1 text-sm font-medium text-amber-800">This runs out soon. Confirm again below to keep your badge.</p>}
            </div>
          </div>
        ) : (
          <p className="text-zinc-700">
            {state.expiredAt ? `Your student check ran out on ${longDate(state.expiredAt)}. ` : "Not verified yet. "}
            Use your student email (fastest) or upload a document.
          </p>
        )}
      </Panel>

      {showRenew && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title="Option 1: Your Student Email" icon="message">
            <p className="mb-4 text-sm text-zinc-600">We&apos;ll email a 6-digit code to your university or TAFE address (it ends in .edu.au). We only keep the address to stop it verifying a second account.</p>
            {sentTo ? (
              <form action={checkStudentCode} className="space-y-3">
                <input type="hidden" name="sentTo" value={sentTo} />
                <p role="status" className="text-sm text-zinc-700">We sent a code to <strong>{sentTo}</strong>. It works for 30 minutes.</p>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">6-digit code</span>
                  <input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required className={`${field} max-w-40 tracking-widest`} />
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <button type="submit" className={primary}>Confirm</button>
                  <Link href="/student/verify" className="text-sm text-brand-700 underline">Use a different email</Link>
                </div>
              </form>
            ) : (
              <form action={sendStudentCode} className="space-y-3">
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">Student email</span>
                  <input type="email" name="email" autoComplete="email" required placeholder="you@student.uni.edu.au" className={field} />
                </label>
                <button type="submit" className={primary}>Email Me a Code</button>
              </form>
            )}
          </Panel>

          <Panel title="Option 2: a Document" icon="id">
            <p className="mb-2 text-sm text-zinc-600">
              Any one of these, showing your name, the institution and the current year. Our team checks it, then <strong>deletes the file</strong>. We keep only what kind of document it was and the result.
            </p>
            <ul className="mb-3 list-disc pl-5 text-sm text-zinc-700">
              {Object.values(STUDENT_DOC_LABEL).map((l) => <li key={l}>{l}</li>)}
            </ul>
            {lastRejected?.reviewNote && pendingDocs.length === 0 && (
              <p className="mb-3 rounded-md bg-amber-50 p-3 text-sm text-amber-900">Last time our team said: {lastRejected.reviewNote}</p>
            )}
            {pendingDocs.length > 0 && (
              <ul className="mb-3 space-y-2" aria-label="Documents waiting for our team">
                {pendingDocs.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 p-3 text-sm">
                    <span><strong>{d.documentType ? STUDENT_DOC_LABEL[d.documentType] : "Document"}</strong> · waiting for our team</span>
                    <form action={removeStudentDoc}>
                      <input type="hidden" name="verificationId" value={d.id} />
                      <button type="submit" className="text-sm font-medium text-red-700 underline">Remove</button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
            <StudentDocUploader options={Object.entries(STUDENT_DOC_LABEL).map(([value, label]) => ({ value, label }))} label="Upload a document" />
          </Panel>
        </div>
      )}
    </>
  );
}
