import { applyRate, type BasisPoints, type Cents } from "@/lib/money";

// How the management fee relates to GST. Until the founder confirms with an
// accountant, the site shows the fee as quoted and says GST is to be confirmed.
export type FeeGstTreatment = "inclusive" | "exclusive" | "unconfirmed";

export type EarningsInput = {
  bedrooms: number; // rooms offered, 1-10
  weeklyPricePerRoom: Cents;
  occupiedWeeks: number; // per year, 0-52
  weeklyUtilities: Cents; // extra utility costs per occupied week, all rooms
  weeklyHousehold: Cents; // extra food/consumables etc. per occupied week, all rooms
  setupCosts: Cents; // one-off furnishing/setup, counted in the first year
};

export type FeeRates = { managementFeeBps: BasisPoints; gstBps: BasisPoints; gst: FeeGstTreatment };

export const SENSITIVITY_WEEKS = [36, 40, 44, 48, 52] as const;

export function validateInput(input: EarningsInput): EarningsInput {
  const whole = (n: number, min: number, max: number) => Number.isSafeInteger(n) && n >= min && n <= max;
  if (!whole(input.bedrooms, 1, 10)) throw new RangeError("bedrooms must be 1-10");
  if (!whole(input.occupiedWeeks, 0, 52)) throw new RangeError("occupiedWeeks must be 0-52");
  for (const key of ["weeklyPricePerRoom", "weeklyUtilities", "weeklyHousehold", "setupCosts"] as const) {
    if (!whole(input[key], 0, 100_000_000)) throw new RangeError(`${key} must be 0-$1,000,000`);
  }
  return input;
}

/** StudyNest's fee on a gross amount, including GST on the fee when it is charged on top. */
export function feeOn(gross: Cents, rates: FeeRates): Cents {
  const fee = applyRate(gross, rates.managementFeeBps);
  return rates.gst === "exclusive" ? fee + applyRate(fee, rates.gstBps) : fee;
}

function annualPayout(input: EarningsInput, rates: FeeRates, weeks: number) {
  const gross = input.bedrooms * input.weeklyPricePerRoom * weeks;
  const fee = feeOn(gross, rates);
  return { gross, fee, payout: gross - fee };
}

/**
 * Estimated host earnings. Every amount is whole cents; nothing here is a promise
 * of income. Annual figures use occupied weeks; monthly is annual / 12.
 */
export function estimateEarnings(raw: EarningsInput, rates: FeeRates) {
  const input = validateInput(raw);
  const weeklyGross = input.bedrooms * input.weeklyPricePerRoom;
  const weeklyFee = feeOn(weeklyGross, rates);
  const annual = annualPayout(input, rates, input.occupiedWeeks);
  const annualExpenses = (input.weeklyUtilities + input.weeklyHousehold) * input.occupiedWeeks + input.setupCosts;
  return {
    weekly: { gross: weeklyGross, fee: weeklyFee, payout: weeklyGross - weeklyFee },
    annual,
    monthlyPayout: Math.round(annual.payout / 12),
    annualExpenses,
    // Can be negative when costs exceed income.
    annualAfterExpenses: annual.payout - annualExpenses,
    sensitivity: SENSITIVITY_WEEKS.map((weeks) => ({
      weeks,
      payout: annualPayout(input, rates, weeks).payout,
    })),
  };
}
