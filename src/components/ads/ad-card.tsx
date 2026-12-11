// One labelled ad (D-060). Clicks go through /go/ad/[id] so we can count them; views are
// counted once the ad is actually on screen. Nothing about the visitor is recorded.
import { ViewBeacon } from "./view-beacon";

export type AdView = { id: number; advertiser: string; headline: string; body: string; cta: string };

export function AdCard({ ad, preview = false }: { ad: AdView; preview?: boolean }) {
  return (
    <aside aria-label={`Advertisement from ${ad.advertiser}`} className="relative overflow-hidden rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm sm:flex sm:items-center sm:gap-5">
      {!preview && <ViewBeacon id={ad.id} />}
      <span aria-hidden className="mb-3 flex size-12 flex-none items-center justify-center rounded-xl bg-brand-50 text-lg font-bold text-brand-800 sm:mb-0">
        {ad.advertiser.trim().charAt(0).toUpperCase()}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold tracking-wide text-zinc-600 uppercase">
          <span className="mr-2 rounded bg-zinc-100 px-1.5 py-0.5 text-zinc-700">Ad</span>
          {ad.advertiser}
        </p>
        <p className="mt-1 text-lg font-semibold">{ad.headline}</p>
        <p className="mt-0.5 text-zinc-700">{ad.body}</p>
      </div>
      <a
        href={preview ? undefined : `/go/ad/${ad.id}`}
        target="_blank"
        rel="sponsored noopener"
        aria-disabled={preview || undefined}
        className="mt-4 inline-flex flex-none items-center rounded-full border border-brand-600 px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50 sm:mt-0"
      >
        {ad.cta}
        <span className="sr-only"> (opens {ad.advertiser}&apos;s site in a new tab)</span>
      </a>
    </aside>
  );
}
