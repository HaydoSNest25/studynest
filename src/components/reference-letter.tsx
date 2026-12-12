// A reference letter, laid out to read (and print) like one.
import { Logo } from "@/components/site-header";

const month = (d: string) => new Intl.DateTimeFormat("en-AU", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
const date = (d: Date) => new Intl.DateTimeFormat("en-AU", { dateStyle: "long", timeZone: "Australia/Sydney" }).format(d);

export function ReferenceLetter({ r, studentName }: {
  r: { letter: string | null; wouldHostAgain: boolean | null; answeredAt: Date | null; startsOn: string; endsOn: string; town: string | null; hostFirstName: string | null; hostName: string };
  studentName: string;
}) {
  const host = r.hostFirstName || r.hostName.split(" ")[0] || "The host";
  return (
    <article translate="no" className="rounded-2xl border border-zinc-200 bg-surface p-6 shadow-sm sm:p-10 print:border-0 print:p-0 print:shadow-none">
      <div className="mb-8 flex flex-wrap items-start justify-between gap-4 border-b border-zinc-200 pb-6">
        <Logo className="text-lg [&_img]:size-8" />
        <div className="text-right text-sm text-zinc-600">
          <p className="font-semibold text-zinc-900">Reference letter</p>
          {r.answeredAt && <p>{date(r.answeredAt)}</p>}
        </div>
      </div>
      <p className="mb-1 text-sm font-semibold tracking-wide text-brand-700 uppercase">Verified StudyNest stay</p>
      <h2 className="font-display text-2xl font-bold tracking-tight">{studentName}</h2>
      <p className="mt-1 text-zinc-600">
        Stayed with {host}{r.town ? ` in ${r.town}` : ""} from {month(r.startsOn)} to {month(r.endsOn)}.
      </p>
      <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-sm font-semibold text-brand-800 ring-1 ring-brand-200">
        {r.wouldHostAgain ? `${host} would host ${studentName.split(" ")[0]} again` : `${host} wouldn't host ${studentName.split(" ")[0]} again`}
      </p>
      <div className="mt-6 leading-relaxed whitespace-pre-wrap text-zinc-800">{r.letter}</div>
      <p className="mt-6 font-medium">{host}</p>
      <p className="text-sm text-zinc-600">Host on StudyNest</p>
      <p className="mt-8 border-t border-zinc-200 pt-4 text-xs text-zinc-600">
        StudyNest confirms this stay was booked and completed through StudyNest. The words are the host&apos;s own. StudyNest is a marketplace and doesn&apos;t verify every statement in the letter.
      </p>
    </article>
  );
}
