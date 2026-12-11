// Detailed review ratings (D-059). Pure, so forms in the browser can use it.
export const STUDENT_ASPECTS = {
  accuracy: "Room as described",
  cleanliness: "Cleanliness",
  communication: "Host communication",
  study: "Good for studying",
  value: "Value for money",
} as const;

export const HOST_ASPECTS = {
  tidiness: "Tidy and clean",
  communication: "Communication",
  house_rules: "Respected house rules",
  payments: "Paid rent on time",
} as const;

export type ReviewSide = "student" | "host";

export function aspectsFor(side: ReviewSide): Record<string, string> {
  return side === "student" ? STUDENT_ASPECTS : HOST_ASPECTS;
}

/** Reads aspect ratings from a form: every aspect for the side, each 1-5. Returns an error message or the ratings. */
export function parseAspects(side: ReviewSide, read: (name: string) => unknown): { ok: true; aspects: Record<string, number> } | { ok: false; error: string } {
  const aspects: Record<string, number> = {};
  for (const [key, label] of Object.entries(aspectsFor(side))) {
    const n = Number(read(`aspect_${key}`));
    if (!Number.isInteger(n) || n < 1 || n > 5) return { ok: false, error: `Rate "${label}" from 1 to 5.` };
    aspects[key] = n;
  }
  return { ok: true, aspects };
}

/** Average of each aspect across reviews, rounded to one decimal. Aspects nobody rated are left out. */
export function averageAspects(rows: { aspects: Record<string, number> | null }[], side: ReviewSide) {
  return Object.entries(aspectsFor(side))
    .map(([key, label]) => {
      const values = rows.map((r) => r.aspects?.[key]).filter((v): v is number => typeof v === "number");
      return { key, label, average: values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10 : null, count: values.length };
    })
    .filter((a) => a.average != null);
}
