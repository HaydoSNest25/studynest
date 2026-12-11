// Suggestions for the admin quick search box, as you type. Staff only.
import { getDb } from "@/db";
import { formatAud } from "@/lib/money";
import { adminSearch, resultLinks } from "@/modules/admin/search";
import { getCurrentUser } from "@/modules/auth/server";
import { allow } from "@/modules/security/limits";

export async function GET(request: Request) {
  const me = await getCurrentUser();
  // Same rule as staff pages: staff role and an authenticator app.
  if (!me || !(me.roles.includes("staff") || me.roles.includes("admin")) || !me.hasAuthenticator) {
    return Response.json({ error: "Not allowed" }, { status: 403 });
  }
  if (!(await allow(getDb(), "search", me.id))) return Response.json({ error: "Too many searches" }, { status: 429 });
  const q = new URL(request.url).searchParams.get("q") ?? "";
  const links = resultLinks(await adminSearch(getDb(), q), formatAud).slice(0, 10);
  return Response.json({ links }, { headers: { "Cache-Control": "no-store" } });
}
