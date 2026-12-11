import { getDb } from "@/db";
import { hasPermission } from "@/modules/security/permissions";
import { getCurrentUser } from "@/modules/auth/server";
import { proofFileForStaff } from "@/modules/hosts/property-proofs";
import { photoStore } from "@/modules/photos/store";

// Shows one right-to-host document (D-016) to staff, only while it waits to be checked.
// Never cached and never offered as a download: once staff record the outcome the
// file is deleted and this returns 404.
export async function GET(_request: Request, ctx: RouteContext<"/api/host-proofs/[id]">) {
  const id = Number((await ctx.params).id);
  const user = await getCurrentUser();
  if (!user || !Number.isSafeInteger(id) || id <= 0) return new Response("Not found", { status: 404 });
  // Staff powers count only once their authenticator app is on, as everywhere else.
  let roles = user.hasAuthenticator ? user.roles : user.roles.filter((r) => r !== "staff" && r !== "admin");
  // Staff also need the "hosts" job ticked (D-047).
  if (!(await hasPermission(getDb(), { id: user.id, roles }, "hosts"))) roles = roles.filter((r) => r !== "staff" && r !== "admin");
  const proof = await proofFileForStaff(getDb(), { id: user.id, roles }, id);
  const store = photoStore();
  if (!proof || !store) return new Response("Not found", { status: 404 });
  const file = await store.get(proof.key);
  if (!file || file === "not-modified") return new Response("Not found", { status: 404 });
  return new Response(file.stream, {
    headers: {
      // The type we sniffed at upload, not whatever the store says.
      "Content-Type": proof.contentType,
      "Content-Disposition": "inline",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
