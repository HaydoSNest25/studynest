import { Suspense } from "react";
import { DateInput } from "@/components/date-input";
import { getDb } from "@/db";
import { settingsHistory } from "@/modules/admin/admin";
import { requireUser } from "@/modules/auth/server";
import { getPlatformSetting, ROOM_LIMIT_KEY } from "@/modules/listings/listings";
import { AU_STATES } from "@/lib/au-states";
import { policySettings } from "@/modules/bookings/refunds";
import { isGstRegistered } from "@/modules/ledger/ledger";
import { scheduleSetting, updateGstRegistration, updatePolicySetting, updateRoomLimit, updateAffordabilityRule, updateAutoApproval } from "../actions";
import { AdminPage, Badge, Notice, sydney } from "../ui";
import { BrandLoader } from "@/components/brand-loader";
import { Icon, type IconName } from "@/components/app/icons";
import { aud } from "@/components/rooms/labels";
import { featuredPriceHistory, featuredWeekPrice } from "@/modules/featured/featured";
import { updateFeaturedPrice } from "../marketplace-actions";

const LABELS = { management_fee_bps: "Service fee", gst_rate_bps: "GST rate" } as const;
const pct = (bps: number) => `${(bps / 100).toFixed(bps % 100 ? 2 : 0)}%`;
const field = "mt-1 block w-full rounded-lg border border-zinc-300 bg-surface px-3 py-2 font-normal outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/30";

export default function SettingsPage(props: PageProps<"/admin/settings">) {
  return (
    <AdminPage title="Fees and rates">
      <Suspense fallback={<BrandLoader />}>
        <Settings {...props} />
      </Suspense>
    </AdminPage>
  );
}

async function Settings({ searchParams }: PageProps<"/admin/settings">) {
  await requireUser({ roles: ["admin"] });
  const rows = await settingsHistory(getDb());
  const roomLimits = await Promise.all(AU_STATES.map(async (s) => [s, await getPlatformSetting(getDb(), ROOM_LIMIT_KEY[s])] as const));
  const roomLimit = roomLimits[0]![1];
  const policy = await policySettings(getDb());
  const rentRule = await getPlatformSetting(getDb(), "affordability_max_rent_percent");
  const autoOn = (await getPlatformSetting(getDb(), "auto_approve_rooms")) === 1;
  const spotPercent = await getPlatformSetting(getDb(), "auto_approve_spot_check_percent");
  const gstRegistered = await isGstRegistered(getDb());
  const now = new Date();
  const current = (key: keyof typeof LABELS) => rows.find((r) => r.key === key && r.effectiveFrom <= now);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(now);
  const featuredPrice = await featuredWeekPrice(getDb());
  const featuredHistory = await featuredPriceHistory(getDb());
  const fee = current("management_fee_bps");
  const gst = current("gst_rate_bps");
  const tiles: { label: string; value: string; note: string; href: string; icon: IconName }[] = [
    { label: "Service fee", value: fee ? pct(fee.valueBps) : "Not set", note: "Including GST, taken from rent", href: "#fees", icon: "wallet" },
    { label: "GST rate", value: gst ? pct(gst.valueBps) : "Not set", note: gstRegistered ? "Registered for GST" : "Not registered for GST", href: "#gst", icon: "receipt" },
    { label: "Featured rooms", value: featuredPrice ? `${aud(featuredPrice)}/wk` : "Off", note: featuredPrice ? "Paid placement in search" : "Set a price to switch on", href: "#featured", icon: "star" },
    { label: "Places per host", value: `NSW ${roomLimit}`, note: "Set per state", href: "#places", icon: "home" },
    { label: "Automatic approval", value: autoOn ? "On" : "Off", note: `${spotPercent}% spot-checked`, href: "#auto", icon: "check" },
    { label: "Affordability rule", value: `${rentRule}%`, note: "Of verified weekly money in", href: "#afford", icon: "chart" },
  ];
  const card = "scroll-mt-24 rounded-2xl border border-zinc-200 bg-surface p-6 shadow-sm";
  const button = "whitespace-nowrap rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover";
  return (
    <>
      <Notice searchParams={await searchParams} />
      <p className="mb-6 max-w-3xl text-sm text-zinc-600">
        Every change here is kept as history and never rewritten. Money changes can be scheduled ahead; past bookings always use the
        rate that applied at the time.
      </p>
      <ul className="mb-10 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {tiles.map((t) => (
          <li key={t.label}>
            <a href={t.href} className="group flex h-full items-start gap-4 rounded-2xl border border-zinc-200 bg-surface p-5 shadow-sm transition hover:border-brand-300 hover:shadow-md">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700"><Icon name={t.icon} /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-zinc-600">{t.label}</span>
                <span className="mt-0.5 block font-display text-2xl font-bold tabular-nums text-zinc-900">{t.value}</span>
                <span className="block text-xs text-zinc-500">{t.note}</span>
              </span>
              <span className="self-center text-sm font-semibold text-brand-700 opacity-80 group-hover:opacity-100">Change<Icon name="chevron" className="ml-0.5 inline size-4" /></span>
            </a>
          </li>
        ))}
      </ul>

      <h2 className="mb-3 text-xs font-semibold tracking-wider text-zinc-500 uppercase">Money</h2>
      <div className="mb-10 grid gap-6 lg:grid-cols-2">
      <section id="fees" className={card}>
        <h3 className="mb-1 text-lg font-bold">Service fee and GST rate</h3>
        <p className="mb-4 text-sm text-zinc-600">
          Changes start at midnight Sydney time on the date you choose. They can&apos;t be undone or backdated, only replaced by a newer change.
        </p>
        <form action={scheduleSetting} className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Setting</span>
            <select name="key" className={field} defaultValue="management_fee_bps">
              <option value="management_fee_bps">Service fee (incl. GST)</option>
              <option value="gst_rate_bps">GST rate</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium">New value (%)</span>
            <input name="percent" inputMode="decimal" required placeholder="13" autoComplete="off" className={field} />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Starts on</span>
            <DateInput name="effectiveFrom" min={today} required className={field} />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Reason</span>
            <input name="reason" required minLength={5} maxLength={500} placeholder="e.g. Launch pricing approved" className={field} />
          </label>
          <div className="sm:col-span-2"><button type="submit" className={button}>Schedule Change</button></div>
        </form>
      </section>

      <section id="featured" className={card}>
        <h3 className="mb-1 text-lg font-bold">Featured rooms</h3>
        <p className="mb-4 text-sm text-zinc-600">
          Now: <strong>{featuredPrice ? `${aud(featuredPrice)} a week` : "off"}</strong>. Hosts can pay to show a live room first in searches it already matches,
          for 1, 2 or 4 weeks, labelled &ldquo;Featured · paid&rdquo;. At most 3 show at once and they take turns. Enter 0 to switch it off.
          Test payments only until live payments are approved.
        </p>
        <form action={updateFeaturedPrice} className="grid gap-4 sm:grid-cols-[9rem_1fr]">
          <label className="block text-sm font-medium">Price a week ($)
            <input name="price" inputMode="decimal" required placeholder="9.95" defaultValue={featuredPrice ? (featuredPrice / 100).toFixed(2) : ""} autoComplete="off" className={field} />
          </label>
          <label className="block text-sm font-medium">Reason
            <input name="reason" required maxLength={500} placeholder="e.g. Launch price" className={field} />
          </label>
          <div><button type="submit" className={button}>Save Price</button></div>
        </form>
        {featuredHistory.length > 0 && (
          <details className="mt-4 text-sm">
            <summary className="cursor-pointer font-medium text-brand-700">Price history</summary>
            <ul className="mt-2 space-y-1 text-zinc-700">
              {featuredHistory.map((h) => <li key={h.id}>{sydney(h.effectiveFrom)}: {h.valueCents ? `${aud(h.valueCents)} a week` : "off"} · {h.reason}</li>)}
            </ul>
          </details>
        )}
      </section>

      <section id="gst" className={card}>
        <h3 className="mb-1 text-lg font-bold">GST registration</h3>
        <p className="mb-4 text-sm text-zinc-600">
          Now: <strong>{gstRegistered ? "registered for GST" : "not registered for GST"}</strong>. While not registered,
          receipts to hosts say so and include no GST. Once registered, our fees become tax invoices showing the GST
          inside them. Use the date the ATO registration starts; earlier receipts are never changed.
        </p>
        <form action={updateGstRegistration} className="grid gap-4 sm:grid-cols-2">
          <fieldset className="text-sm sm:col-span-2">
            <legend className="font-medium">Registered for GST?</legend>
            <label className="mr-4 inline-flex items-center gap-2"><input type="radio" name="registered" value="yes" required /> Yes</label>
            <label className="inline-flex items-center gap-2"><input type="radio" name="registered" value="no" /> No</label>
          </fieldset>
          <label className="block text-sm font-medium">From
            <DateInput name="effectiveFrom" required min={today} defaultValue={today} className={field} />
          </label>
          <label className="block text-sm font-medium">Reason
            <input name="reason" maxLength={500} className={field} />
          </label>
          <div><button type="submit" className={button}>Save GST Registration</button></div>
        </form>
      </section>
      </div>

      <h2 className="mb-3 text-xs font-semibold tracking-wider text-zinc-500 uppercase">Rules</h2>
      <div className="mb-10 grid gap-6 lg:grid-cols-2">
      <section id="places" className={`${card} flex flex-col`}>
        <h3 className="mb-1 text-lg font-bold">Student places per host</h3>
        <p className="mb-3 text-sm text-zinc-600">
          The most students one private host can offer places to, across all their listings, by the state the home is in
          (D-071). Each state has its own boarding or rooming house threshold: NSW 5+ residents, Victoria 4+ people, South
          Australia 2+ rooms. Organisations can be raised one by one on their host page. Takes effect straight away for new and
          changed listings.
        </p>
        <dl className="mb-4 grid grid-cols-4 gap-2 text-sm">
          {roomLimits.map(([s, n]) => (
            <div key={s} className="rounded-lg bg-zinc-50 px-3 py-2 ring-1 ring-inset ring-zinc-200">
              <dt className="text-xs font-semibold text-zinc-500">{s}</dt>
              <dd className="font-bold tabular-nums">{n}</dd>
            </div>
          ))}
        </dl>
        <form action={updateRoomLimit} className="mt-auto grid gap-4 sm:grid-cols-[1fr_7rem]">
          <label className="block text-sm font-medium">State
            <select name="state" defaultValue="NSW" className={field}>
              {AU_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <label className="block text-sm font-medium">New limit
            <input name="value" type="number" min={1} max={20} defaultValue={roomLimit} className={field} />
          </label>
          <label className="block text-sm font-medium sm:col-span-2">Reason
            <input name="reason" maxLength={500} className={field} />
          </label>
          <div className="sm:col-span-2"><button type="submit" className={button}>Change Limit</button></div>
        </form>
      </section>
      <section id="cancellations" className={`${card} flex flex-col`}>
        <h3 className="mb-1 text-lg font-bold">Cancellations and Refunds</h3>
        <p className="mb-3 text-sm text-zinc-600">
          The cancellation policy (D-072). Changes apply to cancellations from now on. The policy wording for students and
          hosts must be updated to match, so check with the lawyer before changing these.
        </p>
        <dl className="mb-4 space-y-1 text-sm">
          {policy.map((p) => (
            <div key={p.key} className="flex justify-between gap-4 border-b border-zinc-100 py-1">
              <dt className="text-zinc-600">{p.label}</dt>
              <dd className="font-bold tabular-nums">{p.value}</dd>
            </div>
          ))}
        </dl>
        <form action={updatePolicySetting} className="mt-auto grid gap-4 sm:grid-cols-[1fr_7rem]">
          <label className="block text-sm font-medium">Setting
            <select name="key" className={field}>
              {policy.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
            </select>
          </label>
          <label className="block text-sm font-medium">New value
            <input name="value" type="number" min={0} max={1000} required className={field} />
          </label>
          <label className="block text-sm font-medium sm:col-span-2">Reason
            <input name="reason" maxLength={500} required className={field} />
          </label>
          <div className="sm:col-span-2"><button type="submit" className={button}>Change Setting</button></div>
        </form>
      </section>
      <section id="auto" className={card}>
        <h3 className="mb-1 text-lg font-bold">Automatic approval of rooms</h3>
        <p className="mb-4 text-sm text-zinc-600">
          Now: <strong>{autoOn ? "on" : "off"}</strong>, with <strong>{spotPercent}%</strong> spot-checked. When on, a room from an approved
          host goes live by itself only if every check passes: police checks, photos, map location, text screening, scam
          wording, copied text, addresses or photos, a normal price for the town, and the host&apos;s history. A host&apos;s first
          room and new hosts always go to a person.
        </p>
        <form action={updateAutoApproval} className="grid gap-4 sm:grid-cols-[8rem_8rem_1fr]">
          <label className="block text-sm font-medium">Switch
            <select name="enabled" defaultValue={autoOn ? "on" : "off"} className={field}>
              <option value="on">On</option>
              <option value="off">Off</option>
            </select>
          </label>
          <label className="block text-sm font-medium">Spot check (%)
            <input name="spotCheckPercent" type="number" min={0} max={100} defaultValue={spotPercent} className={field} />
          </label>
          <label className="block text-sm font-medium">Reason
            <input name="reason" maxLength={500} className={field} />
          </label>
          <div><button type="submit" className={button}>Save</button></div>
        </form>
      </section>
      <section id="afford" className={card}>
        <h3 className="mb-1 text-lg font-bold">Affordability rule</h3>
        <p className="mb-4 text-sm text-zinc-600">
          Now: <strong>{rentRule}%</strong>. Rent counts as covered when it is at most this share of a student&apos;s verified
          weekly money in (or savings and a family guarantee cover the whole stay). Hosts see only &ldquo;Rent covered&rdquo; or
          &ldquo;Rent is a stretch&rdquo;. Takes effect straight away for new checks.
        </p>
        <form action={updateAffordabilityRule} className="grid gap-4 sm:grid-cols-[8rem_1fr]">
          <label className="block text-sm font-medium">New rule (%)
            <input name="value" type="number" min={10} max={100} defaultValue={rentRule} className={field} />
          </label>
          <label className="block text-sm font-medium">Reason
            <input name="reason" maxLength={500} className={field} />
          </label>
          <div><button type="submit" className={button}>Change Rule</button></div>
        </form>
      </section>
      </div>

      <details className="rounded-2xl border border-zinc-200 bg-surface shadow-sm" open={rows.length <= 6}>
        <summary className="cursor-pointer p-5 text-lg font-bold">Fee and GST history ({rows.length})</summary>
        <div className="overflow-x-auto border-t border-zinc-200">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-50 text-zinc-600">
              <tr>
                <th className="p-3 font-medium">Setting</th>
                <th className="p-3 font-medium">Value</th>
                <th className="p-3 font-medium">Starts</th>
                <th className="p-3 font-medium">Reason</th>
                <th className="p-3 font-medium">By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="p-3">
                    {LABELS[r.key]}{" "}
                    {current(r.key)?.id === r.id && <Badge tone="brand">Current</Badge>}
                    {r.effectiveFrom > now && <Badge tone="amber">Scheduled</Badge>}
                  </td>
                  <td className="p-3 tabular-nums">{pct(r.valueBps)}</td>
                  <td className="p-3">{sydney(r.effectiveFrom)}</td>
                  <td className="p-3">{r.reason}</td>
                  <td className="p-3">{r.createdBy ?? "System"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}
