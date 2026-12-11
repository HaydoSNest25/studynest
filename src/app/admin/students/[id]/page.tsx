import Link from "next/link";
import { AssignBox } from "../../tasks/task-ui";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { formatAud } from "@/lib/money";
import { assessmentHistory, INCOME_DOC_LABEL, listIncomeDocuments } from "@/modules/affordability/affordability";
import { CATEGORY_LABEL, FREQUENCY_LABEL } from "@/modules/affordability/calc";
import { listForStudent, STATUS_LABEL } from "@/modules/applications/applications";
import { requireStaff } from "@/modules/auth/server";
import { getPlatformSetting } from "@/modules/listings/listings";
import { getStudentProfile } from "@/modules/students/profile";
import { listVerifications, verificationState } from "@/modules/students/verification";
import { AdminPage, Badge, Notice } from "../../ui";
import { AffordabilityCalculator } from "./calculator";
import { BrandLoader } from "@/components/brand-loader";

const sydney = (d: Date) => new Intl.DateTimeFormat("en-AU", { dateStyle: "medium", timeStyle: "short", timeZone: "Australia/Sydney" }).format(d);
const day = (iso: string) => new Intl.DateTimeFormat("en-AU", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

export default function StudentPage(props: PageProps<"/admin/students/[id]">) {
  return (
    <AdminPage title="Student">
      <Suspense fallback={<BrandLoader />}>
        <Student {...props} />
      </Suspense>
    </AdminPage>
  );
}

async function Student({ params, searchParams }: PageProps<"/admin/students/[id]">) {
  const me = await requireStaff("students");
  const id = decodeURIComponent((await params).id);
  const db = getDb();
  const [u] = await db.select({ id: users.id, name: users.name, email: users.email }).from(users).where(eq(users.id, id));
  if (!u) notFound();
  const [profile, verifications, docs, history, apps, percent] = await Promise.all([
    getStudentProfile(db, id),
    listVerifications(db, id),
    listIncomeDocuments(db, id),
    assessmentHistory(db, id),
    listForStudent(db, id),
    getPlatformSetting(db, "affordability_max_rent_percent"),
  ]);
  const v = verificationState(verifications);
  const waiting = docs.filter((d) => d.status === "pending");
  const s = profile.student;
  const latestApp = apps[0]?.a;
  const self = me.id === id;
  return (
    <>
      <Link href="/admin/students" className="text-sm text-brand-700 underline">All students</Link>
      <Notice searchParams={await searchParams} />
      <section className="mt-4 mb-6 rounded-xl border border-zinc-200 bg-surface p-6">
        <h2 className="text-lg font-bold">{u.name}</h2>
        <p className="text-sm text-zinc-600">{u.email}</p>
        <p className="mt-2 flex flex-wrap gap-2 text-sm">
          {v.state === "verified" ? <Badge tone="brand">Student verified until {sydney(v.expiresAt)}</Badge> : <Badge tone="amber">Not verified</Badge>}
          <Badge tone={profile.complete ? "brand" : "grey"}>{profile.complete ? "Profile complete" : "Profile incomplete"}</Badge>
        </p>
        {s && <p className="mt-2 text-sm text-zinc-700">{[s.course, s.preferredTown, s.budgetMaxCents ? `budget ${formatAud(s.budgetMaxCents)}/wk` : null].filter(Boolean).join(" · ")}</p>}
        {apps.length > 0 && (
          <ul className="mt-3 space-y-1 text-sm">
            {apps.map(({ a, title }) => <li key={a.id}>{title ?? "Room"}: {formatAud(a.weeklyPriceCents)}/wk, {a.weeks} weeks · {STATUS_LABEL[a.status]}</li>)}
          </ul>
        )}
      </section>

      <section className="mb-6 rounded-xl border border-zinc-200 bg-surface p-6">
        <h2 className="mb-1 text-lg font-bold">Proof of income waiting ({waiting.length})</h2>
        <p className="mb-3 text-sm text-zinc-600">Open each document, enter what it shows below, then save. Never copy account numbers, and never send these to a host.</p>
        {waiting.length === 0 ? (
          <p className="text-zinc-600">Nothing waiting.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {waiting.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3">
                <span>{INCOME_DOC_LABEL[d.documentType]} · sent {sydney(d.uploadedAt)}</span>
                {!self && (
                  <a href={`/api/income-docs/${d.id}`} target="_blank" rel="noopener noreferrer" className="text-brand-700 underline">
                    Open document ({d.contentType === "application/pdf" ? "PDF" : "image"}, {Math.max(1, Math.round(d.sizeBytes / 1024))} KB)
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mb-6 rounded-xl border border-zinc-200 bg-surface p-6">
        <h2 className="mb-1 text-lg font-bold">Affordability calculator</h2>
        <p className="mb-4 text-sm text-zinc-600">
          Rule in force: rent is covered when it is at most <strong>{percent}%</strong> of verified weekly money in, or when savings plus a written family guarantee pay for the whole stay.
        </p>
        {self ? (
          <p className="text-zinc-600">This is your own account: someone else must check it.</p>
        ) : (
          <AffordabilityCalculator
            studentId={id}
            maxRentPercent={percent}
            rentHint={latestApp ? String(latestApp.weeklyPriceCents / 100) : s?.budgetMaxCents ? String(s.budgetMaxCents / 100) : ""}
            weeksHint={latestApp ? String(latestApp.weeks) : s?.stayWeeks ? String(s.stayWeeks) : ""}
          />
        )}
      </section>

      <section className="rounded-xl border border-zinc-200 bg-surface p-6">
        <h2 className="mb-3 text-lg font-bold">Past checks</h2>
        {history.length === 0 ? (
          <p className="text-zinc-600">None yet.</p>
        ) : (
          <ul className="space-y-4 text-sm">
            {history.map((h) => (
              <li key={h.id} className="rounded-lg border border-zinc-200 p-4">
                <p className="font-medium">
                  {formatAud(h.weeklyIncomeCents)} a week in · rent up to {formatAud(Math.floor((h.weeklyIncomeCents * h.maxRentPercent) / 100))} ({h.maxRentPercent}%) · savings {formatAud(h.savingsCents)} · guarantee {formatAud(h.guarantorCents)}
                </p>
                <p className="text-zinc-600">By {h.assessedByName ?? "a former team member"} on {sydney(h.createdAt)} · good until {day(h.validUntil)}</p>
                {h.lines.length > 0 && (
                  <ul className="mt-2 list-disc pl-5 text-zinc-700">
                    {h.lines.map((l) => (
                      <li key={l.id}>{CATEGORY_LABEL[l.category]}{l.description ? ` (${l.description})` : ""}: {formatAud(l.amountCents)} {FREQUENCY_LABEL[l.frequency]} = {formatAud(l.weeklyCents)} a week</li>
                    ))}
                  </ul>
                )}
                {h.note && <p className="mt-2 text-zinc-600">Note: {h.note}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
      <AssignBox kind="student" refId={u.id} me={me} title={`Student: ${u.name}`} />
    </>
  );
}
