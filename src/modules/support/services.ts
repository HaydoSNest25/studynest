// Help lines and official bodies for students and hosts (Hayden asked 11 Dec 2026).
// Numbers and links checked 11 Dec 2026. Re-check yearly: services rename and move.

export type Service = { name: string; what: string; phone?: string; url?: string; hours?: string };
export type ServiceGroup = { id: string; title: string; intro: string; services: Service[] };

export const URGENT: Service[] = [
  { name: "Emergency (police, fire, ambulance)", what: "If someone is in danger right now.", phone: "000" },
  { name: "Police Assistance Line", what: "Report a crime that isn't an emergency (not available in Victoria: call your local station).", phone: "131 444" },
  { name: "Lifeline", what: "Crisis support and suicide prevention.", phone: "13 11 14", url: "https://www.lifeline.org.au", hours: "24/7" },
  { name: "1800RESPECT", what: "Sexual assault, domestic and family violence counselling.", phone: "1800 737 732", url: "https://www.1800respect.org.au", hours: "24/7" },
];

export const SERVICE_GROUPS: ServiceGroup[] = [
  {
    id: "tenancy",
    title: "Renting and your rights",
    intro: "The official body for renting in each state or territory. They explain your rights and help sort out disputes.",
    services: [
      { name: "NSW Fair Trading", what: "Renting rules, bonds and disputes in NSW.", phone: "13 32 20", url: "https://www.fairtrading.nsw.gov.au" },
      { name: "Tenants' Union of NSW", what: "Free advice for renters in NSW.", url: "https://www.tenants.org.au" },
      { name: "Consumer Affairs Victoria", what: "Renting rules and disputes in Victoria.", url: "https://www.consumer.vic.gov.au" },
      { name: "Residential Tenancies Authority (QLD)", what: "Renting rules and bonds in Queensland.", url: "https://www.rta.qld.gov.au" },
      { name: "Consumer Protection WA", what: "Renting rules in Western Australia.", url: "https://www.commerce.wa.gov.au/consumer-protection" },
      { name: "Consumer and Business Services SA", what: "Renting rules in South Australia.", url: "https://www.cbs.sa.gov.au" },
      { name: "Consumer, Building and Occupational Services (TAS)", what: "Renting rules in Tasmania.", url: "https://www.cbos.tas.gov.au" },
      { name: "Access Canberra", what: "Renting rules in the ACT.", url: "https://www.accesscanberra.act.gov.au" },
      { name: "NT Consumer Affairs", what: "Renting rules in the Northern Territory.", url: "https://consumeraffairs.nt.gov.au" },
    ],
  },
  {
    id: "housing",
    title: "Housing crisis and homelessness",
    intro: "If you have nowhere safe to stay tonight, or might soon lose your home.",
    services: [
      { name: "Link2home (NSW)", what: "Emergency accommodation and homelessness help in NSW.", phone: "1800 152 152", url: "https://www.nsw.gov.au/housing-and-construction/social-affordable/emergency-housing/homelessness", hours: "24/7" },
      { name: "Help in other states", what: "The Australian Government's list of each state's housing crisis line.", url: "https://treasury.gov.au/policy-topics/housing/help-and-support-housing" },
      { name: "Ask Izzy", what: "Find nearby food, a bed, money help and more.", url: "https://askizzy.org.au" },
    ],
  },
  {
    id: "mental-health",
    title: "Mental health",
    intro: "Talking to someone helps. These are free and confidential.",
    services: [
      { name: "Beyond Blue", what: "Anxiety, depression and feeling low.", phone: "1300 22 4636", url: "https://www.beyondblue.org.au", hours: "24/7" },
      { name: "headspace", what: "Mental health support for people aged 12 to 25, online or in person.", url: "https://headspace.org.au" },
      { name: "Suicide Call Back Service", what: "Counselling for anyone affected by suicide.", phone: "1300 659 467", url: "https://www.suicidecallbackservice.org.au", hours: "24/7" },
      { name: "13YARN", what: "Crisis support by and for Aboriginal and Torres Strait Islander people.", phone: "13 92 76", url: "https://www.13yarn.org.au", hours: "24/7" },
      { name: "QLife", what: "Support for LGBTIQ+ people.", phone: "1800 184 527", url: "https://qlife.org.au" },
      { name: "Kids Helpline", what: "Counselling for young people aged 5 to 25.", phone: "1800 55 1800", url: "https://kidshelpline.com.au", hours: "24/7" },
    ],
  },
  {
    id: "health",
    title: "Health",
    intro: "Not sure if you need a doctor? Start here.",
    services: [
      { name: "healthdirect", what: "Talk to a registered nurse about any health worry.", phone: "1800 022 222", url: "https://www.healthdirect.gov.au", hours: "24/7" },
    ],
  },
  {
    id: "food-money",
    title: "Food and money",
    intro: "Help with groceries, bills and money stress.",
    services: [
      { name: "Foodbank", what: "Find food relief near you.", url: "https://www.foodbank.org.au" },
      { name: "National Debt Helpline", what: "Free financial counselling.", phone: "1800 007 007", url: "https://ndh.org.au" },
    ],
  },
  {
    id: "gambling-drugs",
    title: "Gambling, alcohol and drugs",
    intro: "Confidential help for you or someone you care about.",
    services: [
      { name: "Gambling Help Online", what: "Counselling and support for gambling.", phone: "1800 858 858", url: "https://www.gamblinghelponline.org.au", hours: "24/7" },
      { name: "National Alcohol and Other Drug Hotline", what: "Advice and referral to local services.", phone: "1800 250 015", url: "https://www.health.gov.au/contacts/national-alcohol-and-other-drug-hotline", hours: "24/7" },
    ],
  },
  {
    id: "safety",
    title: "Safety and reporting",
    intro: "Report something without giving your name, or get help after something happened.",
    services: [
      { name: "Crime Stoppers", what: "Report crime information anonymously.", phone: "1800 333 000", url: "https://www.crimestoppers.com.au" },
      { name: "Report a problem to StudyNest", what: "Anything about a stay, a host or a student. Our team reads every report.", url: "/contact" },
    ],
  },
];

/** "13 11 14" -> "tel:131114" */
export const telHref = (phone: string) => `tel:${phone.replace(/\s+/g, "")}`;
