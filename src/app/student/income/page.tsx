import Link from "next/link";
import { Suspense } from "react";
import { PageHeader, Panel } from "@/components/app/app-shell";
import { Alert } from "@/components/form";
import { getDb } from "@/db";
import { formatAud } from "@/lib/money";
import { currentAssessment, INCOME_DOC_LABEL, listIncomeDocuments } from "@/modules/affordability/affordability";
import { requireUser } from "@/modules/auth/server";
import { removeIncomeDoc } from "./actions";
import { IncomeUploader } from "./uploader";
import { BrandLoader } from "@/components/brand-loader";

const longDate = (iso: string) => new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

export default function IncomePage(props: PageProps<"/student/income">) {
  return (
    <>
      <Link href="/student" className="text-sm text-brand-700 underline">Back to your profile</Link>
      <PageHeader
        title="Show you can pay the rent"
        intro="Optional, but hosts prefer it. Upload proof of the money you have coming in. Our team works out what rent you can afford, then deletes your documents."
      />
      <Suspense fallback={<BrandLoader />}>
        <Income {...props} />
      </Suspense>
    </>
  );
}

async function Income({ searchParams }: PageProps<"/student/income">) {
  const me = await requireUser({ roles: ["student"] });
  const q = await searchParams;
  const db = getDb();
  const [docs, assessment] = await Promise.all([listIncomeDocuments(db, me.id), currentAssessment(db, me.id)]);
  const waiting = docs.filter((d) => d.status === "pending");
  return (
    <>
      <div className="mb-6 space-y-3">
        {typeof q.error === "string" && <Alert>{q.error}</Alert>}
        {q.removed && <Alert tone="info">Document removed and deleted.</Alert>}
      </div>

      <Panel className="mb-6" title="Your result" icon="wallet">
        {assessment ? (
          <div className="space-y-2 text-zinc-700">
            <p>
              Our team checked your money in: <strong>{formatAud(assessment.weeklyIncomeCents)} a week</strong>. Rent up to{" "}
              <strong>{formatAud(Math.floor((assessment.weeklyIncomeCents * assessment.maxRentPercent) / 100))} a week</strong> ({assessment.maxRentPercent}% of that) counts as covered.
            </p>
            {assessment.savingsCents + assessment.guarantorCents > 0 && (
              <p>
                Savings and family guarantee: <strong>{formatAud(assessment.savingsCents + assessment.guarantorCents)}</strong>. If that pays for your whole stay, the rent counts as covered too.
              </p>
            )}
            <p className="text-sm text-zinc-500">Good until {longDate(assessment.validUntil)}. Hosts only see &ldquo;Rent covered&rdquo; or &ldquo;Rent is a stretch&rdquo; for their room.</p>
          </div>
        ) : (
          <p className="text-zinc-700">{waiting.length ? "Our team is checking your documents. We'll update this when we're done." : "Not checked yet. Hosts will see “Income not checked yet” on your applications."}</p>
        )}
      </Panel>

      <Panel title="Documents" icon="receipt">
        <p className="mb-2 text-sm text-zinc-600">
          Send what shows your regular money in: wages, Centrelink, a scholarship, family support, or savings. A letter from family who will guarantee your rent counts too.{" "}
          <strong>Hosts never see these.</strong> Our team deletes each file once they&apos;ve checked it.
        </p>
        {waiting.length > 0 && (
          <ul className="my-3 space-y-2" aria-label="Documents waiting for our team">
            {waiting.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 p-3 text-sm">
                <span><strong>{INCOME_DOC_LABEL[d.documentType]}</strong> · waiting for our team</span>
                <form action={removeIncomeDoc}>
                  <input type="hidden" name="documentId" value={d.id} />
                  <button type="submit" className="font-medium text-red-700 underline">Remove</button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <IncomeUploader options={Object.entries(INCOME_DOC_LABEL).map(([value, label]) => ({ value, label }))} label="Upload a document" />
      </Panel>
    </>
  );
}
