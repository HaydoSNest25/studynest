// Public company details (given by Hayden, 11 Dec 2026). Shown in the site footer,
// emails, receipts and fee invoices. Not secret: they are on the ABN Lookup register.
export const COMPANY = {
  legalName: "StudyNest Pty Ltd",
  abn: "85693700364",
  acn: "693700364",
} as const;

/** "85 693 700 364" */
export const formatAbn = (abn: string) => abn.replace(/^(\d{2})(\d{3})(\d{3})(\d{3})$/, "$1 $2 $3 $4");
/** "693 700 364" */
export const formatAcn = (acn: string) => acn.replace(/^(\d{3})(\d{3})(\d{3})$/, "$1 $2 $3");

/** "StudyNest Pty Ltd · ABN 85 693 700 364 · ACN 693 700 364" */
export const companyLine = () =>
  `${COMPANY.legalName} · ABN ${formatAbn(COMPANY.abn)} · ACN ${formatAcn(COMPANY.acn)}`;

/** Acknowledgement of Country, shown in every footer (Hayden's wording, 11 Dec 2026). */
export const ACKNOWLEDGEMENT =
  "StudyNest acknowledges the Traditional Custodians of Country throughout Australia and their continuing connection to land, sea, and community. We pay our respects to Elders past and present.";

/**
 * Social media pages. A link only shows in the footer once its address is filled in
 * here, so there are never dead links. Facebook and LinkedIn given by Hayden 11 Dec 2026.
 */
export const SOCIAL: { name: "Facebook" | "Instagram" | "LinkedIn" | "TikTok" | "YouTube" | "X"; url: string }[] = [
  { name: "Facebook", url: "https://www.facebook.com/profile.php?id=61586015806896" },
  { name: "Instagram", url: "" },
  { name: "LinkedIn", url: "https://www.linkedin.com/company/studynestau/" },
  { name: "TikTok", url: "" },
].filter((s) => s.url) as { name: "Facebook" | "Instagram" | "LinkedIn" | "TikTok" | "YouTube" | "X"; url: string }[];
