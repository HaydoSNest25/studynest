import Link from "next/link";
import { Suspense } from "react";
import { getDb } from "@/db";
import { requireStaff } from "@/modules/auth/server";
import { AD_IDEAS, AD_SLOTS, listAds, listAdSlots, listPartners, PARTNER_CATEGORIES, PARTNER_IDEAS } from "@/modules/marketing/marketing";
import { formatAud } from "@/lib/money";
import { BrandLoader } from "@/components/brand-loader";
import { AdminPage, Badge, Notice } from "../ui";
import { adSlotAction } from "./actions";

const AD_TONE = { live: "brand", draft: "amber", paused: "grey", ended: "grey" } as const;
const PARTNER_TONE = { active: "brand", proposed: "amber", paused: "grey" } as const;
const rate = (clicks: number, views: number) => (views ? `${((clicks / views) * 100).toFixed(1)}%` : "–");

export default function MarketingPage({ searchParams }: PageProps<"/admin/marketing">) {
  return (
    <AdminPage
      title="Ads and partners"
      actions={
        <div className="flex gap-2">
          <Link href="/admin/marketing/ads/new" className="rounded-full bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-hover">New ad</Link>
          <Link href="/admin/marketing/partners/new" className="rounded-full border border-zinc-300 px-4 py-2 text-sm font-semibold hover:bg-zinc-50">New partner</Link>
        </div>
      }
    >
      <Suspense fallback={<BrandLoader />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </AdminPage>
  );
}

async function Body({ searchParams }: Pick<PageProps<"/admin/marketing">, "searchParams">) {
  await requireStaff("marketing");
  const db = getDb();
  const [slots, ads, partners] = await Promise.all([listAdSlots(db), listAds(db), listPartners(db)]);
  return (
    <>
      <Notice searchParams={await searchParams} />
      <p className="mb-6 max-w-3xl text-sm text-zinc-600">
        Ads are sold directly by StudyNest and always labelled &quot;Ad&quot;. There are no ad networks or tracking scripts: we only count daily views (ad on screen for a
        second) and clicks, never who. Partner links appear on <Link href="/deals" className="text-brand-700 underline">Student deals</Link> with a note that we may be paid.
      </p>

      <section aria-labelledby="spaces" className="mb-10">
        <h2 id="spaces" className="mb-3 text-lg font-semibold">Ad spaces</h2>
        <ul className="grid gap-3 md:grid-cols-3">
          {slots.map((s) => (
            <li key={s.slot} className="rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold">{s.label}</p>
                <Badge tone={s.enabled ? "brand" : "grey"}>{s.enabled ? "On" : "Off"}</Badge>
              </div>
              <p className="mt-1 text-sm text-zinc-600">{s.where}</p>
              <form action={adSlotAction} className="mt-3">
                <input type="hidden" name="slot" value={s.slot} />
                <input type="hidden" name="on" value={s.enabled ? "0" : "1"} />
                <button type="submit" className="rounded-full border border-zinc-300 px-3 py-1.5 text-sm font-semibold hover:bg-zinc-50">
                  {s.enabled ? `Switch off ${s.label}` : `Switch on ${s.label}`}
                </button>
              </form>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="ads" className="mb-10">
        <h2 id="ads" className="mb-3 text-lg font-semibold">Ads</h2>
        {ads.length === 0 ? (
          <p className="rounded-xl border border-dashed border-zinc-300 p-6 text-center text-zinc-600">No ads yet. Use New ad when an advertiser has agreed a booking.</p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-surface shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="bg-zinc-50 text-zinc-600">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">Ad</th>
                  <th scope="col" className="px-4 py-2 font-medium">Space</th>
                  <th scope="col" className="px-4 py-2 font-medium">Dates</th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">Views</th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">Clicks</th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">Click rate</th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">Price</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {ads.map(({ ad, views, clicks }) => (
                  <tr key={ad.id}>
                    <td className="px-4 py-2">
                      <Badge tone={AD_TONE[ad.status]}>{ad.status}</Badge>{" "}
                      <Link href={`/admin/marketing/ads/${ad.id}`} className="font-medium text-brand-700 underline">{ad.advertiser}: {ad.headline}</Link>
                    </td>
                    <td className="px-4 py-2">{AD_SLOTS[ad.slot].label}</td>
                    <td className="px-4 py-2 whitespace-nowrap">{ad.startsOn} to {ad.endsOn}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{views.toLocaleString("en-AU")}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{clicks.toLocaleString("en-AU")}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{rate(clicks, views)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{ad.priceCents == null ? "–" : formatAud(ad.priceCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="partners" className="mb-10">
        <h2 id="partners" className="mb-3 text-lg font-semibold">Partner links</h2>
        {partners.length === 0 ? (
          <p className="rounded-xl border border-dashed border-zinc-300 p-6 text-center text-zinc-600">No partners yet. Add one once a partner has given you an affiliate link.</p>
        ) : (
          <ul className="space-y-2">
            {partners.map(({ p, clicks, last30 }) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-zinc-200 bg-surface p-4 shadow-sm">
                <Badge tone={PARTNER_TONE[p.status]}>{p.status}</Badge>
                <Link href={`/admin/marketing/partners/${p.id}`} className="font-medium text-brand-700 underline">{p.partner}</Link>
                <span className="text-sm text-zinc-600">{PARTNER_CATEGORIES[p.category]}</span>
                <span className="ml-auto text-sm text-zinc-600 tabular-nums">{last30} clicks in 30 days · {clicks} in total</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="ideas" className="grid gap-4 md:grid-cols-2">
        <h2 id="ideas" className="sr-only">Ideas</h2>
        <div className="rounded-2xl border border-zinc-200 bg-surface p-5">
          <h3 className="font-semibold">Who might advertise</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-zinc-700">{AD_IDEAS.map((i) => <li key={i}>{i}</li>)}</ul>
        </div>
        <div className="rounded-2xl border border-zinc-200 bg-surface p-5">
          <h3 className="font-semibold">Partner ideas</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-zinc-700">{PARTNER_IDEAS.map((i) => <li key={i.idea}>{PARTNER_CATEGORIES[i.category]}: {i.idea}</li>)}</ul>
        </div>
      </section>
    </>
  );
}
