// Tenancy and bond rules by state (D-075), for granny flats and self-contained places
// (residential tenancies) and for boarding houses and student residences (occupancy
// agreements). Checked 12 Dec 2026 against state bond pages; confirm with the lawyer
// before real use. StudyNest never holds a bond: the student pays it to the state's
// bond authority (or to the host, who must lodge it there). In the NT there is no
// authority and the host holds the security deposit.
import { stateFromPostcode, type AuState } from "./au-states";

export type BondRule = {
  state: AuState;
  /** Who holds the money. */
  heldBy: "authority" | "host";
  authority: string;
  /** How the host must lodge a bond paid to them, in plain words. */
  lodgeRule: string;
  /** Calendar days for our reminder: the law's deadline turned into calendar days, rounded down to stay safe. */
  lodgeDays: number;
  url: string;
  /** The state's standard tenancy agreement, by name. */
  form: string;
};

// The maximum bond StudyNest allows for a tenancy is 4 weeks' rent everywhere: at or
// under every state's cap (some states allow more above a rent threshold).
export const TENANCY_BOND_MAX_WEEKS = 4;
// Boarding houses and student residences: a security deposit of up to 2 weeks
// (NSW occupancy principles cap; the lowest cap we found).
export const OCCUPANCY_DEPOSIT_MAX_WEEKS = 2;

export const BOND_RULES: Record<AuState, BondRule> = {
  NSW: {
    state: "NSW",
    heldBy: "authority",
    authority: "NSW Fair Trading (Rental Bonds Online)",
    lodgeRule: "within 10 working days of receiving it",
    lodgeDays: 14,
    url: "https://www.nsw.gov.au/housing-and-construction/renting-a-place-to-live/residential-rental-bonds",
    form: "the NSW standard form residential tenancy agreement (Residential Tenancies Regulation 2019, Schedule 1)",
  },
  VIC: {
    state: "VIC",
    heldBy: "authority",
    authority: "the Residential Tenancies Bond Authority (RTBA)",
    lodgeRule: "within 10 business days of receiving it",
    lodgeDays: 14,
    url: "https://www.consumer.vic.gov.au/housing/renting/rent-bond-bills-and-condition-reports/bond",
    form: "the Victorian residential rental agreement (Form 1)",
  },
  QLD: {
    state: "QLD",
    heldBy: "authority",
    authority: "the Residential Tenancies Authority (RTA)",
    lodgeRule: "within 10 days of receiving it",
    lodgeDays: 10,
    url: "https://www.rta.qld.gov.au/starting-a-tenancy/rental-bond",
    form: "the Queensland general tenancy agreement (Form 18a)",
  },
  SA: {
    state: "SA",
    heldBy: "authority",
    authority: "Consumer and Business Services (Residential Bonds Online)",
    lodgeRule: "within 2 weeks of receiving it",
    lodgeDays: 14,
    url: "https://www.cbs.sa.gov.au/sections/renting/bonds",
    form: "a South Australian residential tenancy agreement with the terms the Residential Tenancies Act 1995 (SA) requires",
  },
  WA: {
    state: "WA",
    heldBy: "authority",
    authority: "the Bond Administrator (Consumer Protection WA)",
    lodgeRule: "within 14 days of receiving it",
    lodgeDays: 14,
    url: "https://www.consumerprotection.wa.gov.au/lodging-bond",
    form: "the WA residential tenancy agreement (Form 1AA)",
  },
  TAS: {
    state: "TAS",
    heldBy: "authority",
    authority: "the Rental Deposit Authority (MyBond)",
    lodgeRule: "within 3 working days of receiving it",
    lodgeDays: 3,
    url: "https://www.consumeraffairs.tas.gov.au/topics/housing/renting/bonds",
    form: "a written Tasmanian residential tenancy agreement with the terms the Residential Tenancy Act 1997 (Tas) requires",
  },
  ACT: {
    state: "ACT",
    heldBy: "authority",
    authority: "the ACT Revenue Office (Rental Bonds)",
    lodgeRule: "within 2 weeks of receiving it",
    lodgeDays: 14,
    url: "https://www.revenue.act.gov.au/rental-bonds",
    form: "the ACT standard residential tenancy terms (Residential Tenancies Act 1997 (ACT), Schedule 1)",
  },
  NT: {
    state: "NT",
    heldBy: "host",
    authority: "the host (the NT has no bond authority)",
    lodgeRule: "kept by the host, who gives a receipt within 2 business days",
    lodgeDays: 2,
    url: "https://nt.gov.au/property/private-renters/find-out-about-rental-costs/security-deposits-bonds",
    form: "a Northern Territory residential tenancy agreement with the terms the Residential Tenancies Act 1999 (NT) requires",
  },
};

/** The bond rule for a home. Unknown postcodes get NSW, the stricter default. */
export function bondRule(postcode: string | null | undefined): BondRule {
  return BOND_RULES[stateFromPostcode(postcode) ?? "NSW"];
}

export type AgreementKind = "lodger" | "tenancy" | "occupancy";

/** Which agreement a kind of place uses. */
export function agreementKindFor(accommodationType: string): AgreementKind {
  if (accommodationType === "granny_flat" || accommodationType === "self_contained") return "tenancy";
  if (accommodationType === "boarding_house_room" || accommodationType === "student_residence") return "occupancy";
  return "lodger";
}

/** Most a host may ask as a bond or deposit, in cents. Lodgers pay none. */
export function maxBondCents(kind: AgreementKind, weeklyRentCents: number): number {
  if (kind === "tenancy") return weeklyRentCents * TENANCY_BOND_MAX_WEEKS;
  if (kind === "occupancy") return weeklyRentCents * OCCUPANCY_DEPOSIT_MAX_WEEKS;
  return 0;
}

/** The date we remind the host to have lodged a bond paid to them by. */
export function lodgeBy(paidOn: string, rule: BondRule): string {
  return new Date(Date.parse(`${paidOn}T00:00:00Z`) + rule.lodgeDays * 86_400_000).toISOString().slice(0, 10);
}

export const STATE_NAMES: Record<AuState, string> = {
  NSW: "New South Wales",
  VIC: "Victoria",
  QLD: "Queensland",
  SA: "South Australia",
  WA: "Western Australia",
  TAS: "Tasmania",
  ACT: "the Australian Capital Territory",
  NT: "the Northern Territory",
};

/** Free advice and the regulator, named in agreements. */
export const STATE_HELP: Record<AuState, string> = {
  NSW: "NSW Fair Trading",
  VIC: "Consumer Affairs Victoria",
  QLD: "the Residential Tenancies Authority",
  SA: "Consumer and Business Services",
  WA: "Consumer Protection WA",
  TAS: "Consumer, Building and Occupational Services",
  ACT: "Access Canberra",
  NT: "NT Consumer Affairs",
};

/** States where a rooming or boarding house deposit is lodged with the bond authority too. */
const OCCUPANCY_LODGED: readonly AuState[] = ["QLD", "VIC"];

/** Who holds the bond or deposit for this kind of agreement in this state. */
export function bondHeldBy(kind: AgreementKind, rule: BondRule): "authority" | "host" {
  if (kind === "occupancy") return OCCUPANCY_LODGED.includes(rule.state) ? "authority" : "host";
  return rule.heldBy;
}

/** The bond paragraph for an agreement. */
export function bondClause(kind: AgreementKind, rule: BondRule, amount: string | null): string {
  const who = kind === "tenancy" ? { payer: "tenant", holder: "landlord", thing: "bond" } : { payer: "resident", holder: "provider", thing: "security deposit" };
  if (!amount) return `No ${who.thing} is taken under this agreement.`;
  const held = bondHeldBy(kind, rule);
  const limit = kind === "tenancy" ? `no more than ${TENANCY_BOND_MAX_WEEKS} weeks' rent` : `no more than ${OCCUPANCY_DEPOSIT_MAX_WEEKS} weeks' fee`;
  if (held === "authority") {
    return `The ${who.thing} is ${amount} (${limit}). The ${who.payer} pays it straight to ${rule.authority} using its online service where it offers one, or to the ${who.holder}, who must give a receipt and lodge it with ${rule.authority} ${rule.lodgeRule}. The ${who.thing} is paid back through ${rule.authority} at the end. StudyNest never holds the ${who.thing}.`;
  }
  return `The ${who.thing} is ${amount} (${limit}). The ${who.payer} pays it to the ${who.holder}, who gives a receipt, keeps it safe as the law requires and pays it back, less any amount the ${who.payer} agrees to or a tribunal orders, within 14 days after the stay ends. StudyNest never holds the ${who.thing}.`;
}
