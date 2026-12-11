// Structured house rules (D-052): quiet hours, guests and, for rooms in the host's
// own home only, a curfew. Shown on the listing before anyone applies and written
// into the agreement, so nobody is surprised.
//
// Curfews: a host can set reasonable rules for a lodger in their own home. A granny
// flat or self-contained place is usually a tenancy, where a landlord can't restrict
// when a tenant comes and goes, so curfews are switched off for those. A curfew must
// be no earlier than 9pm. Hosts are told that strict curfews can put adult students off.
export const GUESTS = {
  none: "No guests",
  daytime: "Daytime guests only",
  overnight_notice: "Overnight guests with notice to the host",
  overnight_ok: "Overnight guests are fine",
} as const;
export type GuestsRule = keyof typeof GUESTS;

export const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** A curfew between 9pm and 2am is the "reasonable" window we allow. */
export function curfewReasonable(hhmm: string): boolean {
  const m = TIME.exec(hhmm);
  if (!m) return false;
  const mins = Number(m[1]) * 60 + Number(m[2]);
  return mins >= 21 * 60 || mins <= 2 * 60;
}

export function canHaveCurfew(type: string | null | undefined): boolean {
  return type === "room_in_home";
}

/** "22:30" → "10:30pm". */
export function clock(hhmm: string): string {
  const m = TIME.exec(hhmm);
  if (!m) return hhmm;
  const h = Number(m[1]);
  const suffix = h >= 12 ? "pm" : "am";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}${m[2] === "00" ? "" : `:${m[2]}`}${suffix}`.replace(/^12am$/, "midnight").replace(/^12pm$/, "midday");
}

type RulesSource = {
  accommodationType: string | null;
  quietFrom: string | null;
  quietTo: string | null;
  guests: string | null;
  curfew: string | null;
  smokingAllowed: boolean | null;
  petsAllowed: boolean | null;
  houseRules: string | null;
};

/** Plain-English lines, for the listing and the agreement. */
export function houseRuleLines(l: RulesSource): string[] {
  const out: string[] = [];
  if (l.quietFrom && l.quietTo) out.push(`Quiet hours from ${clock(l.quietFrom)} to ${clock(l.quietTo)}.`);
  if (l.guests && l.guests in GUESTS) out.push(`${GUESTS[l.guests as GuestsRule]}.`);
  if (l.curfew && canHaveCurfew(l.accommodationType)) out.push(`Home by ${clock(l.curfew)} (curfew), unless agreed with the host beforehand.`);
  if (l.smokingAllowed === false) out.push("No smoking.");
  else if (l.smokingAllowed === true) out.push("Smoking outside only.");
  if (l.petsAllowed === false) out.push("No pets (assistance animals are always welcome).");
  if (l.houseRules?.trim()) out.push(l.houseRules.trim());
  return out;
}
