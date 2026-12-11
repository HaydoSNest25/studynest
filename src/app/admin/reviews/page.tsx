import { Suspense } from "react";
import { PageHeader } from "@/components/app/app-shell";
import { Alert } from "@/components/form";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { recentReviewsForStaff } from "@/modules/stays/stays";
import { hideReviewAction } from "../problems/actions";
import { BrandLoader } from "@/components/brand-loader";

const when = (d: Date) => new Intl.DateTimeFormat("en-AU", { dateStyle: "medium", timeZone: "Australia/Sydney" }).format(d);

export default function ReviewsPage(props: PageProps<"/admin/reviews">) {
  return (
    <>
      <PageHeader title="Reviews" intro="Recent reviews, newest first. Hide one only if it breaks the rules (for example abuse, discrimination, private details or something untrue that staff have confirmed). Reviews are never edited." />
      <Suspense fallback={<BrandLoader />}>
        <List {...props} />
      </Suspense>
    </>
  );
}

async function List({ searchParams }: PageProps<"/admin/reviews">) {
  await requireUser({ roles: ["staff", "admin"] });
  const q = await searchParams;
  const rows = await recentReviewsForStaff(getDb());
  return (
    <>
      <div className="mb-6 space-y-3">
        {typeof q.ok === "string" && <Alert tone="info">{q.ok}</Alert>}
        {typeof q.error === "string" && <Alert>{q.error}</Alert>}
      </div>
      {rows.length === 0 ? (
        <p className="text-zinc-600">No reviews yet.</p>
      ) : (
        <ul className="space-y-3">
          {rows.map(({ r, author, title }) => (
            <li key={r.id} className="rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm">
              <p className="text-sm text-zinc-600">
                {r.authorRole === "student" ? "Student" : "Host"} {author} · {title ?? "Room"} · {when(r.createdAt)} · {r.rating} out of 5
                {r.publishAfter > new Date() ? " · Not shown yet" : ""}
              </p>
              <p className="mt-1 whitespace-pre-wrap">{r.body}</p>
              {r.hiddenAt ? (
                <p className="mt-2 text-sm text-red-800">Hidden: {r.hiddenReason}</p>
              ) : (
                <form action={hideReviewAction} className="mt-3 flex flex-wrap items-end gap-2">
                  <input type="hidden" name="reviewId" value={r.id} />
                  <label className="text-sm">
                    <span className="mb-1 block font-medium">Reason for hiding</span>
                    <input name="reason" required minLength={5} maxLength={300} className="block w-72 rounded-md border border-zinc-300 bg-surface px-3 py-2" />
                  </label>
                  <button type="submit" className="rounded-md border border-red-300 px-3 py-2 text-sm font-semibold text-red-800 hover:bg-red-50">Hide review</button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
