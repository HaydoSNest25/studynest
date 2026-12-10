// Before a booking, students and hosts talk only through StudyNest, so nobody is
// pressured off the platform (where there's no record and no help if things go
// wrong). Phone numbers, email addresses, links and social handles are masked.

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
];

const WORD_DIGITS = /\b(?:zero|oh|one|two|three|four|five|six|seven|eight|nine)(?:[\s,.-]+(?:zero|oh|one|two|three|four|five|six|seven|eight|nine)){7,}\b/gi;

/** Masks contact details. Returns the text to store and whether anything was hidden. */
export function maskContactDetails(text: string): { text: string; masked: boolean } {
  let out = text;
  for (const pattern of [...PATTERNS, WORD_DIGITS]) out = out.replace(pattern, MASK);
  return { text: out, masked: out !== text };
}
