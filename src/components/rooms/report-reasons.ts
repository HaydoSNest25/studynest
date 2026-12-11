// Plain words for listing report reasons (kept apart from the database module so the
// browser bundle stays small). Must match listing_report_reason in the schema.
export const REPORT_REASON_LABELS = {
  inaccurate: "The details or photos are wrong",
  not_available: "The room isn't really available",
  scam: "It looks like a scam, or they asked to pay outside StudyNest",
  unsafe: "Something about the home seems unsafe",
  discrimination: "It's discriminatory",
  offensive: "Something offensive in the listing",
  other: "Something else",
} as const;
