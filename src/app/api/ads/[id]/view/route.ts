import { getDb } from "@/db";
import { recordAdView } from "@/modules/marketing/marketing";

// access: public on purpose. Anyone who sees an ad can count a view; only live ads count, and only a daily total.
// Counts one on-screen view of an ad (daily total only; nothing about the visitor is kept).
export async function POST(_req: Request, ctx: RouteContext<"/api/ads/[id]/view">) {
  const { id } = await ctx.params;
  const n = Number(id);
  if (Number.isInteger(n) && n > 0) await recordAdView(getDb(), n);
  return new Response(null, { status: 204 });
}
