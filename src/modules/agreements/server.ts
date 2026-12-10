import "server-only";
import { headers } from "next/headers";
import { parseEnv } from "@/lib/env";
import type { SignMeta } from "./agreements";

/** Where a signature came from: the visitor's IP (from the configured header) and browser. */
export async function signMeta(): Promise<SignMeta> {
  const h = await headers();
  let header = "x-forwarded-for";
  try {
    header = parseEnv(process.env).AUTH_IP_HEADER;
  } catch {
    // keep the default
  }
  const ip = h.get(header)?.split(",")[0]?.trim() || null;
  return { ip: ip && ip.length <= 64 ? ip : null, userAgent: h.get("user-agent") };
}
