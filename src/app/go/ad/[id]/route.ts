import { getDb } from "@/db";
import { recordAdClick } from "@/modules/marketing/marketing";

// Counts a click on an ad, then sends the visitor to the advertiser.
export async function GET(req: Request, ctx: RouteContext<"/go/ad/[id]">) {
  const { id } = await ctx.params;
  const n = Number(id);
  const url = Number.isInteger(n) && n > 0 ? await recordAdClick(getDb(), n) : null;
  if (!url) return Response.redirect(new URL("/", req.url), 303);
  return new Response(null, { status: 302, headers: { Location: url, "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" } });
}
