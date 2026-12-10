// Money is always held as integer cents (AUD minor units). Never use floats for money.
// Percentages are held as integer basis points: 1300 bps = 13.00%.
// Rates are passed in from versioned commercial settings (milestone 2), never hardcoded.

export type Cents = number;
export type BasisPoints = number;

function assertWholeNonNegative(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${name} must be a non-negative whole number, got ${value}`);
  }
}

/**
 * Applies a basis-point rate to an amount in cents, rounding half up to the
 * nearest cent. Uses integer arithmetic only.
 */
export function applyRate(amount: Cents, rate: BasisPoints): Cents {
  assertWholeNonNegative(amount, "amount");
  assertWholeNonNegative(rate, "rate");
  if (rate > 10_000) throw new RangeError(`rate cannot exceed 10000 bps, got ${rate}`);
  // amount * rate / 10000, rounded half up, via integer maths.
  const product = amount * rate;
  if (!Number.isSafeInteger(product)) throw new RangeError("amount too large");
  return Math.floor((product + 5_000) / 10_000);
}

/**
 * Splits a gross amount into the platform fee and the host's share.
 * The two parts always sum exactly to the gross amount.
 */
export function splitManagementFee(gross: Cents, feeRate: BasisPoints) {
  const fee = applyRate(gross, feeRate);
  return { gross, fee, hostShare: gross - fee };
}

/** Formats cents as Australian dollars for display, e.g. 123456 -> "$1,234.56". */
export function formatAud(amount: Cents): string {
  assertWholeNonNegative(amount, "amount");
  return new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" }).format(
    amount / 100,
  );
}
