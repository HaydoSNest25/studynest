// Whether a host's saved card or direct debit can be charged (D-064). Kept apart so
// listings can check it without pulling in the billing module.
import { sydneyToday } from "@/modules/ledger/ledger";

export function isActive(m: { paymentMethodId: string | null; consentedAt: Date | null; expires: string | null } | null | undefined, now = new Date()): boolean {
  if (!m?.paymentMethodId || !m.consentedAt) return false;
  return !m.expires || m.expires >= sydneyToday(now).slice(0, 7);
}
