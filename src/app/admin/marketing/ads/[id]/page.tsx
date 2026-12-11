import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/db";
import { requireStaff } from "@/modules/auth/server";
import { AD_SLOTS, adStats, getAd, listAdSlots } from "@/modules/marketing/marketing";
import { AdCard } from "@/components/ads/ad-card";
import { BrandLoader } from "@/components/brand-loader";
import { sydneyToday } from "@/modules/ledger/ledger";
import { AdminPage, Badge, Notice } from "../../../ui";
import { adStatusAction } from "../../actions";
import { AdForm } from "../../forms";

const NEXT: Record<string, { status: string; label: string }[]> = {
  draft: [{ status: "live", label: "Make live" }],
  live: [{ status: "paused", label: "Pause" }, { status: "ended", label: "End now" }],
  paused: [{ status: "live", label: "Make live again" }, { status: "ended", label: "End" }],
  ended: [{ status: "draft", label: "Move back to draft" }],
};

export default function AdPage(props: PageProps<"/admin/marketing/ads/[id]">) {
  return (
    <AdminPage title="Ad" actions={<Link href="/admin/marketing" className="text-sm text-brand-700 underline">Back to ads and partners</Link>}>
      <Suspense fallback={<BrandLoader />}>
        <Body {...props} />
      </Suspense>
    </AdminPage>
  );
}

async function Body({ params, searchParams }: PageProps<"/admin/marketing/ads/[id]">) {
  await requireStaff("marketing");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const db = getDb();
  const ad = await getAd(db, id);
  if (!ad) notFound();
  const [stats, slots] = await Promise.all([adStats(db, id), listAdSlots(db)]);
  const slotOn = slots.find((s) => s.slot === ad.slot)?.enabled;
  const today = sydneyToday();
  const showing = ad.status === "live" && slotOn && ad.startsOn <= today && ad.endsOn >= today;
  const totals = stats.reduce((t, d) => ({ views: t.views + d.views, clicks: t.clicks + d.clicks }), { views: 0, clicks: 0 });
  return (
    <>
      <Notice searchParams={await searchParams} />
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Badge tone={showing ? "brand" : "amber"}>{showing ? "Showing now" : "Not showing"}</Badge>
        <span className="text-sm text-zinc-600">
          {AD_SLOTS[ad.slot].label} · {ad.status}
          {!slotOn && " · this ad space is switched off"}
          {ad.status === "live" && ad.startsOn > today && ` · starts ${ad.startsOn}`}
          {ad.endsOn < today && " · its end date has passed"}
        </span>
        <div className="ml-auto flex gap-2">
          {NEXT[ad.status]!.map((n) => (
            <form key={n.status} action={adStatusAction}>
              <input type="hidden" name="id" value={ad.id} />
              <input type="hidden" name="status" value={n.status} />
              <button type="submit" className={n.status === "live" ? "rounded-full bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-hover" : "rounded-full border border-zinc-300 px-4 py-2 text-sm font-semibold hover:bg-zinc-50"}>
                {n.label}
              </button>
            </form>
          ))}
        </div>
      </div>
      <h2 className="mb-2 text-lg font-semibold">Preview</h2>
      <div className="mb-8 max-w-3xl">
        <AdCard ad={ad} preview />
      </div>
      <h2 className="mb-2 text-lg font-semibold">Results</h2>
      <p className="mb-3 text-sm text-zinc-600">
        {totals.views.toLocaleString("en-AU")} views · {totals.clicks.toLocaleString("en-AU")} clicks
        {totals.views > 0 && ` · ${((totals.clicks / totals.views) * 100).toFixed(1)}% click rate`}. Daily totals only, by Sydney date.
      </p>
      {stats.length > 0 && (
        <div className="mb-8 max-w-md overflow-hidden rounded-2xl border border-zinc-200 bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-50 text-zinc-600">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">Day</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">Views</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">Clicks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {stats.map((d) => (
                <tr key={d.day}>
                  <td className="px-4 py-1.5">{d.day}</td>
                  <td className="px-4 py-1.5 text-right tabular-nums">{d.views}</td>
                  <td className="px-4 py-1.5 text-right tabular-nums">{d.clicks}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h2 className="mb-2 text-lg font-semibold">Edit</h2>
      <AdForm ad={ad} />
    </>
  );
}
