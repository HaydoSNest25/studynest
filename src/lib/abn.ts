// Australian Business Number check digits (ATO algorithm): subtract 1 from the first
// digit, weight each digit, and the sum must divide by 89. Catches typos before an
// ABN is printed on an invoice. It doesn't prove the ABN is active: ABN Lookup does.
const WEIGHTS = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19];

/** "85 693 700 364" or "85693700364" to "85693700364", or null if not 11 digits. */
export function normaliseAbn(input: string): string | null {
  const digits = input.replace(/[\s-]/g, "");
  return /^\d{11}$/.test(digits) ? digits : null;
}

export function isValidAbn(input: string): boolean {
  const abn = normaliseAbn(input);
  if (!abn) return false;
  const d = abn.split("").map(Number);
  d[0]! -= 1;
  return d.reduce((sum, n, i) => sum + n * WEIGHTS[i]!, 0) % 89 === 0;
}

/** "85693700364" as "85 693 700 364", the way the ATO prints it. */
export function formatAbn(abn: string): string {
  const d = normaliseAbn(abn) ?? abn;
  return d.length === 11 ? `${d.slice(0, 2)} ${d.slice(2, 5)} ${d.slice(5, 8)} ${d.slice(8)}` : d;
}
