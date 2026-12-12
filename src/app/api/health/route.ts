// access: public on purpose (uptime check; reveals nothing private).
// Liveness check for the load balancer and the uptime workflow (.github/workflows/uptime.yml).
// Plain GET says the app is running. "?check=db" also asks the database a trivial question,
// so the alert fires when the site is up but can't reach its data. Neither reveals anything.
import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { getDb } from "@/db";

export async function GET(request: Request) {
  const deep = new URL(request.url).searchParams.get("check") === "db";
  if (!deep) return Response.json({ status: "ok" });
  await connection();
  try {
    await Promise.race([
      getDb().execute(sql`select 1`),
      new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 8000)),
    ]);
    return Response.json({ status: "ok", database: "ok" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ status: "degraded", database: "unreachable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
