import { Suspense } from "react";
import { getDb } from "@/db";
import { settingsHistory } from "@/modules/admin/admin";
import { requireUser } from "@/modules/auth/server";
import { getPlatformSetting } from "@/modules/listings/listings";
import { isGstRegistered } from "@/modules/ledger/ledger";
import { scheduleSetting, updateGstRegistration, updateRoomLimit, updateAffordabilityRule, updateAutoApproval } from "../actions";
import { AdminPage, Badge, Notice, sydney } from "../ui";
import { BrandLoader } from "@/components/brand-loader";

const LABELS = { management_fee_bps: "Management fee", gst_rate_bps: "GST rate" } as const;
const pct = (bps: number) => `${(bps / 100).toFixed(bps % 100 ? 2 : 0)}%`;
const field = "block w-full rounded-md border border-zinc-300 px-3 py-2 outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600";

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
  const roomLimit = await getPlatformSetting(getDb(), "max_student_rooms_per_host");
  const rentRule = await getPlatformSetting(getDb(), "affordability_max_rent_percent");
  const autoOn = (await getPlatformSetting(getDb(), "auto_approve_rooms")) === 1;
  const spotPercent = await getPlatformSetting(getDb(), "auto_approve_spot_check_percent");
  const gstRegistered = await isGstRegistered(getDb());
  const now = new Date();
  const current = (key: keyof typeof LABELS) => rows.find((r) => r.key === key && r.effectiveFrom <= now);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(now);
  return (
    <>
      <Notice searchParams={await searchParams} />
      <div className="mb-8 grid gap-4 sm:grid-cols-2">
        {(Object.keys(LABELS) as (keyof typeof LABELS)[]).map((k) => (
          <div key={k} className="rounded-xl border border-zinc-200 bg-surface p-5">
            <p className="text-sm text-zinc-600">{LABELS[k]} in force now</p>
            <p className="mt-1 font-display text-3xl font-bold">{current(k) ? pct(current(k)!.valueBps) : "Not set"}</p>
          </div>
        ))}
      </div>

      <section className="mb-10 max-w-xl rounded-xl border border-zinc-200 bg-surface p-6">
        <h2 className="mb-1 text-lg font-bold">Schedule a change</h2>
        <p className="mb-4 text-sm text-zinc-600">
          Changes start at midnight Sydney time on the date you choose. Past rates are kept, so earlier payments always use
          the rate that applied then. Changes can&apos;t be undone or backdated, only replaced by a newer change.
        </p>
        <form action={scheduleSetting} className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Setting</span>
            <select name="key" className={field} defaultValue="management_fee_bps">
              <option value="management_fee_bps">Management fee (incl. GST)</option>
              <option value="gst_rate_bps">GST rate</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium">New value (%)</span>
            <input name="percent" inputMode="decimal" required placeholder="13" className={field} />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Starts on</span>
            <input name="effectiveFrom" type="date" min={today} required className={field} />
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-sm font-medium">Reason</span>
            <input name="reason" required minLength={5} maxLength={500} placeholder="e.g. Launch pricing approved by Hayden" className={field} />
          </label>
          <div className="sm:col-span-2">
            <button type="submit" className="rounded-md bg-brand-600 px-4 py-2 font-medium text-white hover:bg-brand-hover">
              Schedule change
            </button>
          </div>
        </form>
      </section>

      <h2 className="mb-3 text-lg font-bold">History</h2>
      <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-surface">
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
      <section className="mt-10 max-w-xl rounded-xl border border-zinc-200 bg-surface p-6">
        <h2 className="mb-1 font-semibold">Student places per host</h2>
        <p className="mb-4 text-sm text-zinc-600">
          Now: <strong>{roomLimit}</strong>. The most students one host can offer places to, across all their listings.
          Five or more unrelated residents can make a home a registrable boarding house in NSW (other states have similar thresholds). Takes effect straight away
          for new and changed listings.
        </p>
        <form action={updateRoomLimit} className="grid gap-4 sm:grid-cols-[8rem_1fr]">
          <label className="block text-sm font-medium">New limit
            <input name="value" type="number" min={1} max={20} defaultValue={roomLimit} className={field} />
          </label>
          <label className="block text-sm font-medium">Reason
            <input name="reason" maxLength={500} className={field} />
          </label>
          <div><button type="submit" className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover">Change limit</button></div>
        </form>
      </section>
      <section className="mt-10 max-w-xl rounded-xl border border-zinc-200 bg-surface p-6">
        <h2 className="mb-1 font-semibold">Automatic approval of rooms</h2>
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
          <div><button type="submit" className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover">Save</button></div>
        </form>
      </section>
      <section className="mt-10 max-w-xl rounded-xl border border-zinc-200 bg-surface p-6">
        <h2 className="mb-1 font-semibold">Affordability rule</h2>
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
          <div><button type="submit" className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover">Change rule</button></div>
        </form>
      </section>
      <section className="mt-10 max-w-xl rounded-xl border border-zinc-200 bg-surface p-6">
        <h2 className="mb-1 font-semibold">GST registration</h2>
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
            <input name="effectiveFrom" type="date" required min={today} defaultValue={today} className={field} />
          </label>
          <label className="block text-sm font-medium">Reason
            <input name="reason" maxLength={500} className={field} />
          </label>
          <div><button type="submit" className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover">Save GST registration</button></div>
        </form>
      </section>
    </>
  );
}
