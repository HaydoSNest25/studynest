import "server-only";
import { parseEnv } from "@/lib/env";

/** Who issues receipts: legal name and (once set) ABN, from configuration. */
export function businessDetails(): { name: string; abn: string | null } {
  const env = parseEnv(process.env);
  return { name: env.BUSINESS_LEGAL_NAME, abn: env.BUSINESS_ABN ?? null };
}

/** "51 824 753 556" */
export const formatAbn = (abn: string) => abn.replace(/^(\d{2})(\d{3})(\d{3})(\d{3})$/, "$1 $2 $3 $4");
