// The host onboarding sections. Kept free of database code so browser forms can import it.
export type Section = "about" | "home" | "permission" | "safety";
export const SECTIONS: Section[] = ["about", "home", "permission", "safety"];

// Hosts that are organisations rather than people (D-062, D-067).
export const ORG_KINDS = ["boarding_house", "student_accommodation", "university", "organisation"] as const;
export const isOrganisation = (kind: string | null | undefined) => (ORG_KINDS as readonly string[]).includes(kind ?? "");
