import "server-only";
import { parseEnv } from "@/lib/env";

/** Who issues receipts: legal name and (once set) ABN, from configuration. */
export function businessDetails(): { name: string; abn: string | null } {
  const env = parseEnv(process.env);
  return { name: env.BUSINESS_LEGAL_NAME, abn: env.BUSINESS_ABN ?? null };
}

export { formatAbn } from "@/lib/company";
