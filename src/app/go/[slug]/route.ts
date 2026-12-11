import { getDb } from "@/db";
import { followPartner } from "@/modules/marketing/marketing";

// Counts a click on a partner (affiliate) link, then sends the visitor to the partner.
export async function GET(req: Request, ctx: RouteContext<"/go/[slug]">) {
  const { slug } = await ctx.params;
  const url = await followPartner(getDb(), slug);
  if (!url) return Response.redirect(new URL("/deals", req.url), 303);
  return new Response(null, { status: 302, headers: { Location: url, "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" } });
}
