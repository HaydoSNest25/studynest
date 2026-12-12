import { NextResponse, type NextRequest } from "next/server";
import { isPublicSiteHost, publicSiteDecision, publicSiteHosts } from "@/lib/public-site";

// Pre-launch public site (D-079). On the domains in PUBLIC_SITE_HOSTS only the marketing pages
// open: sign-in, sign-up, room search and every signed-in area send visitors to the home page,
// and other API routes answer 404. Every other address (the private Vercel one, localhost) is
// untouched. Server actions still check who is signed in themselves; this is a second wall.
export function proxy(request: NextRequest) {
  if (!isPublicSiteHost(request.headers.get("host"), publicSiteHosts())) return NextResponse.next();
  const decision = publicSiteDecision(request.nextUrl.pathname);
  if (decision === "allow") return NextResponse.next();
  if (decision === "home") return NextResponse.redirect(new URL("/", request.url), 307);
  return new NextResponse("Not found", {
    status: 404,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" },
  });
}

export const config = {
  // Built files and images skip the check (they are allowed anyway).
  matcher: ["/((?!_next/static|_next/image).*)"],
};
