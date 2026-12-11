// access: public on purpose (Better Auth handles sign-in, sign-up and sessions itself).
import { createHash } from "node:crypto";
import { toNextJsHandler } from "better-auth/next-js";
import { getAuthSystem } from "@/modules/auth/server";
import { isBlocked, recordSecurityEvent } from "@/modules/security/events";
import { parseEnv } from "@/lib/env";

// All login endpoints (/api/auth/*) are served by Better Auth, which applies the
// rate limits and checks in src/modules/auth/auth.ts. Around it, the security monitor
// (D-048) refuses blocked addresses and records failed sign-ins and wrong codes.

function clientIp(request: Request): string | null {
  let header = "x-forwarded-for";
  try {
    header = parseEnv(process.env).AUTH_IP_HEADER;
  } catch {
    // keep the default
  }
  const ip = request.headers.get(header)?.split(",")[0]?.trim() || null;
  return ip && ip.length <= 64 ? ip : null;
}

/** A short one-way fingerprint of the email tried, so we can count accounts without storing emails. */
async function accountTried(request: Request): Promise<string | null> {
  try {
    const body = (await request.clone().json()) as { email?: unknown };
    if (typeof body.email !== "string") return null;
    return createHash("sha256").update(body.email.trim().toLowerCase()).digest("hex").slice(0, 16);
  } catch {
    return null;
  }
}

async function handler(request: Request) {
  const { auth, db } = getAuthSystem();
  const path = new URL(request.url).pathname.replace(/^\/api\/auth/, "");
  const ip = clientIp(request);
  const writes = request.method === "POST";
  if (writes && (await isBlocked(db, ip))) {
    await recordSecurityEvent(db, { type: "blocked_ip", ip, path });
    return Response.json({ message: "Access from this connection is blocked. Please contact StudyNest." }, { status: 403 });
  }
  const account = writes && path.startsWith("/sign-in") ? await accountTried(request) : null;
  const response = await auth.handler(request);
  if (writes) {
    if (response.status === 429) {
      await recordSecurityEvent(db, { type: "rate_limited", ip, path });
    } else if (response.status === 401 || response.status === 403 || response.status === 400) {
      if (path.startsWith("/sign-in")) await recordSecurityEvent(db, { type: "sign_in_failed", ip, path, detail: { account, status: response.status } });
      else if (path.startsWith("/two-factor/verify")) await recordSecurityEvent(db, { type: "code_failed", ip, path, detail: { status: response.status } });
    }
  }
  return response;
}

export const { GET, POST } = toNextJsHandler(handler);
