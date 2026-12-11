"use server";
import { redirect } from "next/navigation";
import { z, ZodError } from "zod";
import { getDb } from "@/db";
import { requireStaff } from "@/modules/auth/server";
import { adSchema, createAd, createPartner, MarketingError, partnerSchema, setAdSlot, setAdStatus, setPartnerStatus, updateAd, updatePartner } from "@/modules/marketing/marketing";

function back(path: string, params: Record<string, string>): never {
  redirect(`${path}?${new URLSearchParams(params)}`);
}

async function run<T>(path: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof MarketingError) back(path, { error: error.message });
    if (error instanceof ZodError) back(path, { error: error.issues[0]?.message ?? "Please check the form." });
    throw error;
  }
}

const str = (form: FormData, k: string) => String(form.get(k) ?? "");
const adFields = (form: FormData) =>
  adSchema.parse({
    slot: str(form, "slot"),
    advertiser: str(form, "advertiser"),
    headline: str(form, "headline"),
    body: str(form, "body"),
    cta: str(form, "cta"),
    url: str(form, "url"),
    startsOn: str(form, "startsOn"),
    endsOn: str(form, "endsOn"),
    price: str(form, "price"),
    notes: str(form, "notes"),
  });
const partnerFields = (form: FormData) =>
  partnerSchema.parse({ partner: str(form, "partner"), category: str(form, "category"), blurb: str(form, "blurb"), url: str(form, "url"), dealNote: str(form, "dealNote") });
const idOf = (form: FormData) => z.coerce.number().int().positive().parse(form.get("id"));

export async function adSlotAction(form: FormData) {
  const me = await requireStaff("marketing");
  const slot = z.enum(["home", "search", "student_home"]).parse(form.get("slot"));
  const on = form.get("on") === "1";
  await setAdSlot(getDb(), me, slot, on);
  back("/admin/marketing", { ok: on ? "Ad space switched on. Live ads in it will show now." : "Ad space switched off. No ads show there." });
}

export async function saveAdAction(form: FormData) {
  const me = await requireStaff("marketing");
  const raw = form.get("id");
  if (!raw) {
    const ad = await run("/admin/marketing/ads/new", () => createAd(getDb(), me, adFields(form)));
    back(`/admin/marketing/ads/${ad.id}`, { ok: "Ad saved as a draft. Check the preview, then make it live." });
  }
  const id = idOf(form);
  await run(`/admin/marketing/ads/${id}`, () => updateAd(getDb(), me, id, adFields(form)));
  back(`/admin/marketing/ads/${id}`, { ok: "Ad saved." });
}

const AD_OK = { live: "Ad is live. It shows between its dates while its space is switched on.", paused: "Ad paused.", ended: "Ad ended.", draft: "Ad moved back to draft." };
export async function adStatusAction(form: FormData) {
  const me = await requireStaff("marketing");
  const id = idOf(form);
  const status = z.enum(["draft", "live", "paused", "ended"]).parse(form.get("status"));
  await run(`/admin/marketing/ads/${id}`, () => setAdStatus(getDb(), me, id, status));
  back(`/admin/marketing/ads/${id}`, { ok: AD_OK[status] });
}

export async function savePartnerAction(form: FormData) {
  const me = await requireStaff("marketing");
  const raw = form.get("id");
  if (!raw) {
    const p = await run("/admin/marketing/partners/new", () => createPartner(getDb(), me, partnerFields(form)));
    back(`/admin/marketing/partners/${p.id}`, { ok: "Partner saved as proposed. Make it active to show it on Student deals." });
  }
  const id = idOf(form);
  await run(`/admin/marketing/partners/${id}`, () => updatePartner(getDb(), me, id, partnerFields(form)));
  back(`/admin/marketing/partners/${id}`, { ok: "Partner saved." });
}

const PARTNER_OK = { active: "Partner is active and showing on Student deals.", paused: "Partner paused. Its link no longer works.", proposed: "Partner moved back to proposed." };
export async function partnerStatusAction(form: FormData) {
  const me = await requireStaff("marketing");
  const id = idOf(form);
  const status = z.enum(["proposed", "active", "paused"]).parse(form.get("status"));
  await run(`/admin/marketing/partners/${id}`, () => setPartnerStatus(getDb(), me, id, status));
  back(`/admin/marketing/partners/${id}`, { ok: PARTNER_OK[status] });
}
