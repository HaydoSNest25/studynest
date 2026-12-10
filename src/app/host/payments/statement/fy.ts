import { financialYear, financialYearOf, sydneyToday, type FinancialYear } from "@/modules/ledger/ledger";

/** The financial year asked for in ?fy=2026, or the current one. Refuses silly years. */
export function fyFromParam(value: unknown): FinancialYear | null {
  if (value === undefined) return financialYearOf(sydneyToday());
  if (typeof value !== "string" || !/^20\d{2}$/.test(value)) return null;
  return financialYear(Number(value));
}
