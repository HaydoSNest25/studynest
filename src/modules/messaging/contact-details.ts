// Until a stay starts, students and hosts talk only through StudyNest, so nobody is
// pressured off the platform (where there's no record and no help if things go
// wrong). Phone numbers, email addresses, links, social handles, street addresses,
// ID and bank numbers are masked, and swearing is hidden. Offers to pay more than
// the listed rent (rent bidding) are flagged to staff.

export const MASK = "[contact details hidden until a booking is confirmed]";

const PATTERNS: RegExp[] = [
  // Email addresses, including "name at domain dot com" spellings.
  /[A-Z0-9._%+-]+\s*(?:@|\(at\)|\[at\]|\bat\b)\s*[A-Z0-9-]+(?:\s*(?:\.|\(dot\)|\[dot\]|\bdot\b)\s*[A-Z0-9-]+)*\s*(?:\.|\(dot\)|\[dot\]|\bdot\b)\s*(?:com|net|org|au|edu|gov|io|me|co|info)\b/gi,
  // Web links and bare domains.
  /\b(?:https?:\/\/|www\.)\S+/gi,
  /\b[A-Z0-9-]+\.(?:com|net|org|au|io|me|co|info|link|ly)(?:\.[a-z]{2})?\b(?:\/\S*)?/gi,
  // Social handles like @someone (not an email: those are caught above).
  /(?<![\w.])@[A-Z0-9_.]{3,}/gi,
  // Phone numbers: 8 or more digits, allowing spaces, dots, dashes and brackets between them.
  /(?:\+?\d[\s().-]*){8,}\d/g,
  // Street addresses: a number, a street name and a street type ("12 Willow Street", "3/45 Fitzmaurice St").
  /\b\d{1,5}[A-Z]?(?:\s*\/\s*\d{1,5}[A-Z]?)?\s+(?:[A-Z][A-Za-z'-]+\s+){1,3}(?:St|Street|Rd|Road|Ave|Avenue|Lane|Ln|Dr|Drive|Ct|Court|Cres|Crescent|Pl|Place|Cl|Close|Pde|Parade|Way|Tce|Terrace|Hwy|Highway|Blvd|Boulevard|Cct|Circuit|Gr|Grove|Sq|Square|Ave)\b\.?/gi,
  // Bank BSBs (062-000) and other long numbers: account, licence, Medicare, tax file numbers.
  /\b\d{3}[\s-]\d{3}\b(?!\s*(?:a week|pw|per week|weeks?|km|m\b))/gi,
  /\b\d{6,}\b/g,
];

// Passport and licence-style numbers: one or two capital letters then 6 to 8 digits.
const ID_NUMBER = /\b[A-Z]{1,2}\d{6,8}\b/g;

const WORD_DIGITS = /\b(?:zero|oh|one|two|three|four|five|six|seven|eight|nine)(?:[\s,.-]+(?:zero|oh|one|two|three|four|five|six|seven|eight|nine)){7,}\b/gi;

/** Masks contact details. Returns the text to store and whether anything was hidden. */
export function maskContactDetails(text: string): { text: string; masked: boolean } {
  let out = text;
  for (const pattern of [...PATTERNS, WORD_DIGITS, ID_NUMBER]) out = out.replace(pattern, MASK);
  return { text: out, masked: out !== text };
}

// Swear words and slurs, hidden in messages and refused in reviews. Matched as whole
// words (and common spellings), so "Scunthorpe" or "class" are safe.
const PROFANITY = /\b(?:f+u+c+k+\w*|f\*+k\w*|sh[i1]t+\w*|c+u+n+t+s?|b[i1]tch\w*|bastards?|dickheads?|wank\w*|arseholes?|assholes?|sluts?|whores?|retards?|fag+ots?|fags?|n[i1]gg\w*|coons?|boongs?|pricks?|twats?|bollocks)\b/gi;
export const SWEAR_MASK = "****";

export function hideProfanity(text: string): { text: string; hidden: boolean } {
  const out = text.replace(PROFANITY, SWEAR_MASK);
  return { text: out, hidden: out !== text };
}

// Rent bidding: offering or asking for more than the advertised rent. Banned for NSW
// tenancies and against StudyNest's rules for every stay. Flagged for staff, not masked.
const RENT_BIDDING = [
  /\b(?:pay|offer|give|happy to pay|willing to pay)\b[^.?!\n]{0,40}\b(?:more|extra|higher|above|over|on top)\b[^.?!\n]{0,30}\b(?:rent|week|asking|price|listed|advertised)\b/i,
  /\b(?:outbid|best offer|highest offer|bidding|bid)\b/i,
  /\b(?:anyone|someone|others?)\b[^.?!\n]{0,30}\b(?:offered|offering|pays?)\b[^.?!\n]{0,20}\bmore\b/i,
];

export function looksLikeRentBidding(text: string): boolean {
  return RENT_BIDDING.some((p) => p.test(text));
}

/** Everything a message goes through before a stay starts. */
export function screenMessage(text: string): { text: string; masked: boolean; rentBidding: boolean } {
  const contact = maskContactDetails(text);
  const clean = hideProfanity(contact.text);
  return { text: clean.text, masked: contact.masked || clean.hidden, rentBidding: looksLikeRentBidding(text) };
}
