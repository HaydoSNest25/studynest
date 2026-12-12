import { NextResponse, type NextRequest } from "next/server";
import { isLoginCookie, isPublicSiteHost, publicSiteDecision, publicSiteHosts, publicStage } from "@/lib/public-site";

// Staged opening of the public site (D-079), enforced on the server for every request to the
// domains in PUBLIC_SITE_HOSTS:
//   - paths that aren't open yet go to the home page (API routes answer 404), so sign-in and
//     sign-up can't be reached by typing the address or calling the API directly;
//   - until login opens, login cookies are dropped before the app sees the request, so no one is
//     signed in there and server actions refuse anything that needs an account.
// Every other address (the private Vercel one, localhost) is untouched.
export function proxy(request: NextRequest) {
  if (!isPublicSiteHost(request.headers.get("host"), publicSiteHosts())) return NextResponse.next();
  const stage = publicStage();
  if (stage === "open") return NextResponse.next();

  const decision = publicSiteDecision(request.nextUrl.pathname, stage);
  if (decision === "home") return NextResponse.redirect(new URL("/", request.url), 307);
  if (decision === "not-found") {
    return new NextResponse("Not found", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" },
    });
  }

  const cookies = request.cookies.getAll();
  if (!cookies.some((c) => isLoginCookie(c.name))) return NextResponse.next();
  const headers = new Headers(request.headers);
  const kept = cookies.filter((c) => !isLoginCookie(c.name)).map((c) => `${c.name}=${c.value}`);
  if (kept.length) headers.set("cookie", kept.join("; "));
  else headers.delete("cookie");
  return NextResponse.next({ request: { headers } });
}

export const config = {
  // Built files and images skip the check (they are allowed at every stage).
  matcher: ["/((?!_next/static|_next/image).*)"],
};
