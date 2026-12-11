// Australian states and territories, worked out from a 4-digit postcode (Australia Post
// ranges). Used where a rule only applies in one state, e.g. NSW short-term rental
// registration (D-039: StudyNest launches nationwide).
export const AU_STATES = ["NSW", "VIC", "QLD", "SA", "WA", "TAS", "ACT", "NT"] as const;
export type AuState = (typeof AU_STATES)[number];

export const STATE_NAME: Record<AuState, string> = {
  NSW: "New South Wales",
  VIC: "Victoria",
  QLD: "Queensland",
  SA: "South Australia",
  WA: "Western Australia",
  TAS: "Tasmania",
  ACT: "Australian Capital Territory",
  NT: "Northern Territory",
};

const RANGES: [number, number, AuState][] = [
  [200, 299, "ACT"],
  [800, 999, "NT"],
  [1000, 2599, "NSW"],
  [2600, 2618, "ACT"],
  [2619, 2899, "NSW"],
  [2900, 2920, "ACT"],
  [2921, 2999, "NSW"],
  [3000, 3999, "VIC"],
  [4000, 4999, "QLD"],
  [5000, 5999, "SA"],
  [6000, 6999, "WA"],
  [7000, 7999, "TAS"],
  [8000, 8999, "VIC"],
  [9000, 9999, "QLD"],
];

/** "2650" -> "NSW"; null when the postcode is missing or not Australian. */
export function stateFromPostcode(postcode: string | null | undefined): AuState | null {
  if (!postcode || !/^\d{4}$/.test(postcode)) return null;
  const n = Number(postcode);
  return RANGES.find(([lo, hi]) => n >= lo && n <= hi)?.[2] ?? null;
}

/**
 * NSW short-term rental registration (PID-STRA-...) is needed for short stays in NSW.
 * A room with no postcode yet is treated as NSW, so the safer rule applies.
 */
export const needsNswStra = (postcode: string | null | undefined) => {
  const s = stateFromPostcode(postcode);
  return s === null || s === "NSW";
};
