import { getDb } from "@/db";
import { getCurrentUser } from "@/modules/auth/server";
import { personalDataExport } from "@/modules/exports/host-data";

// Downloads everything we hold about the signed-in person, as a JSON file.
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return new Response("Please sign in first.", { status: 401 });
  const data = await personalDataExport(getDb(), user.id);
  if (!data) return new Response("Not found", { status: 404 });
  const day = data.exportedAt.slice(0, 10);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="studynest-my-data-${day}.json"`,
      "Cache-Control": "private, no-store",
    },
  });
}
