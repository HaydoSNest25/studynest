// access: National Crime Check only. Every request must carry the Authorization header we
// set in NCC's webhook settings (NCC_WEBHOOK_TOKEN). Only the check id and status word are
// used; results stay in NCC and staff record the outcome (D-076).
import { getDb } from "@/db";
import { parseEnv } from "@/lib/env";
import { applyNccUpdate } from "@/modules/background-checks/background-checks";
import { nccWebhookAuthorised, parseNccWebhook } from "@/modules/background-checks/ncc";

const MAX_BODY = 64 * 1024;

export async function POST(request: Request) {
  const env = parseEnv(process.env);
  if (!env.NCC_WEBHOOK_TOKEN) return new Response("Webhooks are not set up", { status: 503 });
  if (!nccWebhookAuthorised(request.headers.get("authorization"), env.NCC_WEBHOOK_TOKEN)) return new Response("Not allowed", { status: 401 });
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return new Response("Too large", { status: 413 });
  const text = await request.text();
  if (text.length > MAX_BODY) return new Response("Too large", { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }
  const update = parseNccWebhook(body);
  if (!update) return Response.json({ received: true, used: false });
  try {
    const used = await applyNccUpdate(getDb(), update);
    return Response.json({ received: true, used });
  } catch (error) {
    console.error("NCC webhook failed:", error instanceof Error ? error.message : "unknown");
    return new Response("Try again", { status: 500 });
  }
}
