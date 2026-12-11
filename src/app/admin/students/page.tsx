import { Suspense } from "react";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import Link from "next/link";
import { studentsWithIncomeWaiting } from "@/modules/affordability/affordability";
import { pendingStudentDocuments, recentStudentChecks, STUDENT_DOC_LABEL } from "@/modules/students/verification";
import { AdminPage, Badge, Notice } from "../ui";
import { decideStudentDocument } from "./actions";
import { BrandLoader } from "@/components/brand-loader";

const input = "mt-1 block w-full rounded-md border border-zinc-300 px-3 py-1.5 outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600";
const sydney = (d: Date) => new Intl.DateTimeFormat("en-AU", { dateStyle: "medium", timeStyle: "short", timeZone: "Australia/Sydney" }).format(d);
const day = (d: Date) => new Intl.DateTimeFormat("en-AU", { dateStyle: "medium", timeZone: "Australia/Sydney" }).format(d);

export default function StudentsPage(props: PageProps<"/admin/students">) {
  return (
    <AdminPage title="Students">
      <Suspense fallback={<BrandLoader />}>
        <Students {...props} />
      </Suspense>
    </AdminPage>
  );
}

async function Students({ searchParams }: PageProps<"/admin/students">) {
  const me = await requireUser({ roles: ["staff", "admin"] });
  const db = getDb();
  const [pending, recent, income] = await Promise.all([pendingStudentDocuments(db), recentStudentChecks(db), studentsWithIncomeWaiting(db)]);
  return (
    <>
      <Notice searchParams={await searchParams} />
      <section className="mb-8 rounded-xl border border-zinc-200 bg-surface p-6">
        <h2 className="mb-1 text-lg font-bold">Proof of income to check ({income.length})</h2>
        <p className="mb-4 text-sm text-zinc-600">Open the student, read their documents and use the affordability calculator. Saving deletes the files.</p>
        {income.length === 0 ? (
          <p className="text-zinc-600">Nothing waiting.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {income.map((r) => (
              <li key={r.studentId}>
                <Link href={`/admin/students/${encodeURIComponent(r.studentId)}`} className="font-medium text-brand-700 underline">{r.name}</Link>
                {" "}· {r.count} document{r.count === 1 ? "" : "s"} · waiting since {sydney(r.since)}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mb-8 rounded-xl border border-zinc-200 bg-surface p-6">
        <h2 className="mb-1 text-lg font-bold">Student documents to check ({pending.length})</h2>
        <p className="mb-4 max-w-2xl text-sm text-zinc-600">
          Accept if it shows the student&apos;s name, the institution and a current study period or placement. Recording the
          outcome deletes the file straight away. Don&apos;t copy ID or student numbers anywhere.
        </p>
        {pending.length === 0 ? (
          <p className="text-zinc-600">Nothing waiting.</p>
        ) : (
          <ul className="space-y-4">
            {pending.map((d) => (
              <li key={d.id} className="rounded-lg border border-zinc-200 p-4 text-sm">
                <p>
                  <Link href={`/admin/students/${encodeURIComponent(d.userId)}`} className="font-semibold text-brand-700 underline">{d.name}</Link> ({d.email}) · {d.documentType ? STUDENT_DOC_LABEL[d.documentType] : "Document"} · sent {sydney(d.createdAt)}
                </p>
                {d.userId === me.id ? (
                  <p className="mt-2 text-zinc-600">This is your own document: someone else must check it.</p>
                ) : (
                  <>
                    <p className="mt-2">
                      <a href={`/api/student-docs/${d.id}`} target="_blank" rel="noopener noreferrer" className="text-brand-700 underline">
                        Open document ({d.contentType === "application/pdf" ? "PDF" : "image"}, {Math.max(1, Math.round((d.sizeBytes ?? 0) / 1024))} KB)
                      </a>
                    </p>
                    <form action={decideStudentDocument} className="mt-2 flex flex-wrap items-end gap-2">
                      <input type="hidden" name="verificationId" value={d.id} />
                      <label className="min-w-56 flex-1">Note to the student (needed if not accepted; no numbers)
                        <input name="note" maxLength={300} className={input} />
                      </label>
                      <button name="decision" value="accept" className="rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-hover">Verify student</button>
                      <button name="decision" value="reject" className="rounded-md px-3 py-1.5 text-sm font-medium text-red-700 ring-1 ring-inset ring-red-300 hover:bg-red-50">Not accepted</button>
                    </form>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-zinc-200 bg-surface p-6">
        <h2 className="mb-4 text-lg font-bold">Recent student checks</h2>
        {recent.length === 0 ? (
          <p className="text-zinc-600">No checks yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-zinc-500">
                <tr><th className="py-2 pr-4 font-medium">Student</th><th className="py-2 pr-4 font-medium">How</th><th className="py-2 pr-4 font-medium">Result</th><th className="py-2 pr-4 font-medium">Valid until</th><th className="py-2 font-medium">Checked by</th></tr>
              </thead>
              <tbody>
                {recent.map((r) => (
                  <tr key={r.id} className="border-t border-zinc-100">
                    <td className="py-2 pr-4">{r.name}</td>
                    <td className="py-2 pr-4">{r.method === "institution_email" ? "Student email code" : r.documentType ? STUDENT_DOC_LABEL[r.documentType] : "Document"}</td>
                    <td className="py-2 pr-4">
                      {r.status === "verified" ? <Badge tone="brand">Verified</Badge> : <Badge tone="red">Not accepted</Badge>}
                      {r.reviewNote && <span className="ml-2 text-zinc-600">{r.reviewNote}</span>}
                    </td>
                    <td className="py-2 pr-4">{r.expiresAt ? day(r.expiresAt) : "—"}</td>
                    <td className="py-2">{r.method === "institution_email" ? "Automatic" : r.reviewer ?? "A former team member"}</td>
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
