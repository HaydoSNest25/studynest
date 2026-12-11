// Rules that change with the state the room is in (D-039, nationwide launch).
// Only rules we have checked against a government source are enforced here; the
// rest are open questions for the lawyer (see docs/DECISIONS.md D-039).
//
// Short-stay registers (stays of 3 months or less):
// - NSW: Short-term rental accommodation register, number like PID-STRA-12345,
//   shown on the listing. Covers hosted rooms. (NSW Planning Portal)
// - WA: Short-Term Rental Accommodation Register (from 1 Jan 2025), number must be
//   shown on any advert, covers premises let for under 3 months a year "whether you
//   live at that premises or not". https://www.wa.gov.au/organisation/department-of-local-government-industry-regulation-and-safety/short-term-rental-accommodation-register-frequently-asked-questions
// - Other states: no statewide register (Tasmania's Short Stay Accommodation Act covers
//   visitor accommodation; whether student stays count is a lawyer question).
import { stateFromPostcode, type AuState } from "./au-states";

export type ShortStayRule = {
  state: AuState;
  label: string;
  hint: string;
  example: string;
  pattern: RegExp;
  formatMessage: string;
};

const NSW: ShortStayRule = {
  state: "NSW",
  label: "NSW short-term rental registration number",
  hint: "Stays of 3 months or less are short-term rentals in NSW. Register free on the NSW Planning Portal, then enter the number. Leave blank if you only take longer stays.",
  example: "PID-STRA-12345",
  pattern: /^PID-STRA-[0-9]{1,10}(-[0-9A-Z]{1,6})?$/,
  formatMessage: "Enter the number as it appears on the NSW register, like PID-STRA-12345.",
};

const WA: ShortStayRule = {
  state: "WA",
  label: "WA short-term rental register number",
  hint: "Rooms let for under 3 months in WA must be on the state's Short-Term Rental Accommodation Register, even when you live there. Enter the number it gave you. Leave blank if you only take longer stays.",
  example: "STRA6000ABC123",
  pattern: /^[A-Z0-9][A-Z0-9-]{3,39}$/,
  formatMessage: "Enter the registration number exactly as the WA register shows it (letters, numbers and dashes).",
};

const RULES: Partial<Record<AuState, ShortStayRule>> = { NSW, WA };

/**
 * The short-stay registration this room needs, or null when its state has none.
 * A room with no postcode yet gets the NSW rule, so the stricter rule applies.
 */
export function shortStayRule(postcode: string | null | undefined): ShortStayRule | null {
  const state = stateFromPostcode(postcode);
  if (state === null) return NSW;
  return RULES[state] ?? null;
}

export const needsShortStayRegistration = (postcode: string | null | undefined) => shortStayRule(postcode) !== null;

/**
 * A line added to the agreement for the room's state, where the law says something
 * applies to lodgers. ACT: occupancy agreements (boarders and lodgers) are covered by
 * the Occupancy Principles in the Residential Tenancies Act 1997 (ACT), s 71E.
 */
export function stateAgreementNote(postcode: string | null | undefined): string | null {
  return stateFromPostcode(postcode) === "ACT"
    ? "This is an occupancy agreement in the ACT. The Occupancy Principles in the Residential Tenancies Act 1997 (ACT) apply to it, and nothing in it takes away from them."
    : null;
}
