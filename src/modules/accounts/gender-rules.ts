// Pure rules for gender and same-gender households (D-055). No database code, so
// browser components can import the labels. See gender.ts for the full rules.
export const GENDERS = ["woman", "man", "non_binary", "self_described", "prefer_not"] as const;
export type Gender = (typeof GENDERS)[number];
export const HOUSEHOLDS = ["anyone", "women", "women_non_binary", "men"] as const;
export type Household = (typeof HOUSEHOLDS)[number];

export const GENDER_LABEL: Record<Gender, string> = {
  woman: "Woman",
  man: "Man",
  non_binary: "Non-binary",
  self_described: "I'll describe it myself",
  prefer_not: "Prefer not to say",
};

/** What the household rule says about a home, in public wording. */
export const HOUSEHOLD_LABEL: Record<Household, string> = {
  anyone: "Open to anyone",
  women: "Women-only home",
  women_non_binary: "Women and non-binary people only",
  men: "Men-only home",
};

const WHO_FITS: Record<Household, readonly Gender[] | null> = {
  anyone: null,
  women: ["woman"],
  women_non_binary: ["woman", "non_binary"],
  men: ["man"],
};

/** The household choices a host of this gender may make. */
export function householdChoices(hostGender: Gender | null | undefined): Household[] {
  return HOUSEHOLDS.filter((h) => {
    const fits = WHO_FITS[h];
    return fits === null || (!!hostGender && fits.includes(hostGender));
  });
}

/** Whether someone of this gender can live in (and apply for) a home with this rule. */
export function fitsHousehold(household: Household | null | undefined, gender: Gender | null | undefined) {
  const fits = WHO_FITS[household ?? "anyone"];
  return fits === null || (!!gender && fits.includes(gender));
}

/** Why someone can't apply, in kind words, or null if they can. */
export function householdBlocker(household: Household | null | undefined, gender: Gender | null | undefined): string | null {
  if (fitsHousehold(household, gender)) return null;
  const label = HOUSEHOLD_LABEL[household ?? "anyone"].toLowerCase();
  return gender && gender !== "prefer_not" && gender !== "self_described"
    ? `This host has chosen a ${label.replace(" home", "")} household, so this room isn't available to you.`
    : `This host has chosen a ${label.replace(" home", "")} household. To apply, add your gender in Account > Gender and pronouns. It is never shown to anyone.`;
}

