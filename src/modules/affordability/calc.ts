// The affordability working (D-020). Pure functions with no server imports, so the
// staff calculator shows the same numbers live in the browser that the server
// records. All money in integer cents; nothing is ever a float in storage.
//
// Rule: rent is COVERED when either
//   (a) weekly rent <= maxRentPercent% of verified weekly money in, or
//   (b) verified savings plus a family guarantee cover the whole stay (rent x weeks).
// Otherwise it is a STRETCH. Hosts only ever see covered / stretch.

export type Frequency = "weekly" | "fortnightly" | "monthly" | "yearly";
export type Category = "wages" | "centrelink" | "scholarship" | "family_support" | "other_income";

export const FREQUENCY_LABEL: Record<Frequency, string> = { weekly: "a week", fortnightly: "a fortnight", monthly: "a month", yearly: "a year" };
export const CATEGORY_LABEL: Record<Category, string> = {
  wages: "Wages (job)",
  centrelink: "Centrelink (Youth Allowance, Austudy, etc.)",
  scholarship: "Scholarship or bursary",
  family_support: "Regular family support",
  other_income: "Other regular income",
};

/** Converts an amount to a weekly figure: a year has 52 weeks, a month is 52/12 weeks. */
export function toWeeklyCents(amountCents: number, frequency: Frequency): number {
  switch (frequency) {
    case "weekly":
      return amountCents;
    case "fortnightly":
      return Math.round(amountCents / 2);
    case "monthly":
      return Math.round((amountCents * 12) / 52);
    case "yearly":
      return Math.round(amountCents / 52);
  }
}

export type IncomeLine = { category: Category; amountCents: number; frequency: Frequency; description?: string | null };

export type Working = {
  lines: (IncomeLine & { weeklyCents: number })[];
  weeklyIncomeCents: number;
  maxRentPercent: number;
  /** The most weekly rent income alone covers. */
  maxWeeklyRentCents: number;
  savingsCents: number;
  guarantorCents: number;
  supportCents: number;
};

export function work(lines: IncomeLine[], savingsCents: number, guarantorCents: number, maxRentPercent: number): Working {
  const withWeekly = lines.map((l) => ({ ...l, weeklyCents: toWeeklyCents(l.amountCents, l.frequency) }));
  const weeklyIncomeCents = withWeekly.reduce((sum, l) => sum + l.weeklyCents, 0);
  return {
    lines: withWeekly,
    weeklyIncomeCents,
    maxRentPercent,
    maxWeeklyRentCents: Math.floor((weeklyIncomeCents * maxRentPercent) / 100),
    savingsCents,
    guarantorCents,
    supportCents: savingsCents + guarantorCents,
  };
}

export type Verdict = {
  covered: boolean;
  /** Rent as a share of weekly money in, in whole percent (null when there is no income). */
  rentPercent: number | null;
  byIncome: boolean;
  /** Whole weeks savings + guarantee pay for. */
  weeksCovered: number;
  bySupport: boolean;
  stayCostCents: number;
};

/** Checks one room's rent and stay length against a working. */
export function verdict(w: Pick<Working, "weeklyIncomeCents" | "maxWeeklyRentCents" | "supportCents">, weeklyRentCents: number, weeks: number): Verdict {
  const byIncome = weeklyRentCents <= w.maxWeeklyRentCents && w.weeklyIncomeCents > 0;
  const stayCostCents = weeklyRentCents * weeks;
  const weeksCovered = weeklyRentCents > 0 ? Math.floor(w.supportCents / weeklyRentCents) : 0;
  const bySupport = w.supportCents > 0 && w.supportCents >= stayCostCents;
  return {
    covered: byIncome || bySupport,
    rentPercent: w.weeklyIncomeCents > 0 ? Math.round((weeklyRentCents * 100) / w.weeklyIncomeCents) : null,
    byIncome,
    weeksCovered,
    bySupport,
    stayCostCents,
  };
}
