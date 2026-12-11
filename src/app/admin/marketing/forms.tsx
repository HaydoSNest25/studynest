import { AD_SLOTS, PARTNER_CATEGORIES } from "@/modules/marketing/marketing";
import type { adCampaigns, partnerLinks } from "@/db/schema";
import { saveAdAction as adSaveAction, savePartnerAction as partnerSaveAction } from "./actions";

const input = "block w-full rounded-xl border border-zinc-300 bg-surface px-3 py-2 text-base outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600";
const label = "mb-1 block text-sm font-medium";
const hint = "mb-1 block text-sm text-zinc-600";
const dollars = (c: number | null | undefined) => (c == null ? "" : (c / 100).toFixed(2));

export function AdForm({ ad }: { ad?: typeof adCampaigns.$inferSelect }) {
  return (
    <form action={adSaveAction} className="max-w-3xl space-y-4 rounded-2xl border border-zinc-200 bg-surface p-6 shadow-sm">
      {ad && <input type="hidden" name="id" value={ad.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className={label}>Advertiser</span>
          <input name="advertiser" required maxLength={80} defaultValue={ad?.advertiser} className={input} />
        </label>
        <label className="block">
          <span className={label}>Ad space</span>
          <select name="slot" required defaultValue={ad?.slot ?? "home"} className={input}>
            {Object.entries(AD_SLOTS).map(([k, v]) => (
              <option key={k} value={k}>{v.label}</option>
            ))}
          </select>
        </label>
      </div>
      <label className="block">
        <span className={label}>Headline</span>
        <input name="headline" required maxLength={60} defaultValue={ad?.headline} className={input} />
      </label>
      <div>
        <label htmlFor="f-body" className={label}>Offer</label>
        <p id="h-body" className={hint}>One line, up to 160 characters. No phone numbers or emails: people tap through to the advertiser&apos;s page.</p>
        <textarea id="f-body" aria-describedby="h-body" name="body" required maxLength={160} rows={2} defaultValue={ad?.body} className={input} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className={label}>Button words</span>
          <input name="cta" required maxLength={24} defaultValue={ad?.cta ?? "See the offer"} className={input} />
        </label>
        <label className="block">
          <span className={label}>Link (https://)</span>
          <input name="url" type="url" required maxLength={500} defaultValue={ad?.url} className={input} placeholder="https://" />
        </label>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="block">
          <span className={label}>Starts</span>
          <input name="startsOn" type="date" required defaultValue={ad?.startsOn} className={input} />
        </label>
        <label className="block">
          <span className={label}>Ends</span>
          <input name="endsOn" type="date" required defaultValue={ad?.endsOn} className={input} />
        </label>
        <label className="block">
          <span className={label}>Agreed price (A$, optional)</span>
          <input name="price" inputMode="decimal" defaultValue={dollars(ad?.priceCents)} className={input} placeholder="150.00" />
        </label>
      </div>
      <label className="block">
        <span className={label}>Team notes (optional, never shown)</span>
        <textarea name="notes" maxLength={500} rows={2} defaultValue={ad?.notes ?? ""} className={input} />
      </label>
      <button type="submit" className="rounded-full bg-brand-600 px-5 py-2.5 font-semibold text-white hover:bg-brand-hover">{ad ? "Save ad" : "Save as draft"}</button>
    </form>
  );
}

export function PartnerForm({ partner }: { partner?: typeof partnerLinks.$inferSelect }) {
  return (
    <form action={partnerSaveAction} className="max-w-3xl space-y-4 rounded-2xl border border-zinc-200 bg-surface p-6 shadow-sm">
      {partner && <input type="hidden" name="id" value={partner.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className={label}>Partner name</span>
          <input name="partner" required maxLength={80} defaultValue={partner?.partner} className={input} />
        </label>
        <label className="block">
          <span className={label}>Category</span>
          <select name="category" required defaultValue={partner?.category ?? "moving"} className={input}>
            {Object.entries(PARTNER_CATEGORIES).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </label>
      </div>
      <div>
        <label htmlFor="f-blurb" className={label}>What students get</label>
        <p id="h-blurb" className={hint}>Shown on Student deals. Only describe what the partner has confirmed in writing.</p>
        <textarea id="f-blurb" aria-describedby="h-blurb" name="blurb" required maxLength={200} rows={2} defaultValue={partner?.blurb} className={input} />
      </div>
      <label className="block">
        <span className={label}>Affiliate link (https://)</span>
        <input name="url" type="url" required maxLength={500} defaultValue={partner?.url} className={input} placeholder="https://" />
      </label>
      <div>
        <label htmlFor="f-dealNote" className={label}>Deal notes (team only)</label>
        <p id="h-dealNote" className={hint}>Commission, contact person, contract end date.</p>
        <textarea id="f-dealNote" aria-describedby="h-dealNote" name="dealNote" maxLength={500} rows={2} defaultValue={partner?.dealNote ?? ""} className={input} />
      </div>
      <button type="submit" className="rounded-full bg-brand-600 px-5 py-2.5 font-semibold text-white hover:bg-brand-hover">{partner ? "Save partner" : "Save as proposed"}</button>
    </form>
  );
}
