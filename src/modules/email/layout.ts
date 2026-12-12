import { companyLine, SOCIAL } from "@/lib/company";
// The branded frame around every email (D-033): teal header with the StudyNest mark,
// a white card, a big button for the main link, and a footer with safety advice.
// Table layout and inline styles, because many email apps ignore modern CSS.
import { LOGO_CID } from "./logo";
import type { Email } from "./send-email";

export const BRAND = { teal: "#027D8E", tealDark: "#015F6C", deep: "#014750", ink: "#18181B", muted: "#52525B", line: "#E4E4E7", page: "#F1F6F7", soft: "#F4FAFB" };
const FONT = "'Plus Jakarta Sans','Inter','Segoe UI',Helvetica,Arial,sans-serif";

const escape = (value: string) => value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function button(href: string, label: string) {
  // The main action, plus the address in full underneath for email apps that block buttons.
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 8px"><tr><td style="border-radius:12px;background:${BRAND.teal};background-image:linear-gradient(135deg,${BRAND.teal},${BRAND.tealDark});box-shadow:0 6px 16px rgba(2,125,142,0.28)"><a style="display:inline-block;padding:14px 30px;font-family:${FONT};font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px" href="${href}">${label} &rarr;</a></td></tr></table><p style="margin:0 0 24px;font-size:12px;line-height:1.5;color:${BRAND.muted}">Button not working? Copy this link: <a style="color:${BRAND.teal};word-break:break-all" href="${href}">${href}</a></p>`;
}

/**
 * Turns our plain email fragments into styled ones: a paragraph holding only a link becomes a
 * button (the email's main action), other paragraphs and links get brand styling, and the
 * "StudyNest" sign-off becomes "The StudyNest team".
 */
export function styleFragment(html: string): string {
  return html
    .replace(/<p><a href="([^"]+)">([^<]+)<\/a><\/p>/g, (_m, href: string, label: string) => button(href, label))
    .replace(/<p>StudyNest<\/p>/g, `<p style="margin:24px 0 0;font-size:16px;line-height:1.6;color:${BRAND.ink}">The StudyNest team</p>`)
    .replace(/<p>/g, `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:${BRAND.ink}">`)
    .replace(/<a href="/g, `<a style="color:${BRAND.teal};font-weight:600" href="`);
}

/** First sentence of the plain text, shown as the inbox preview line. */
function preheader(text: string) {
  const body = text.replace(/^Hi [^\n]*\n+/, "").split("\n").find((l) => l.trim()) ?? "";
  return body.length > 140 ? `${body.slice(0, 137)}…` : body;
}

export function brandEmail(email: Email, siteUrl: string): Email {
  const site = new URL(siteUrl);
  const host = site.hostname;
  const link = (path: string) => new URL(path, site).toString();
  const account = link("/account");
  const muted = `font-family:${FONT};font-size:12px;line-height:1.7;color:${BRAND.muted}`;
  const footLink = (href: string, label: string) => `<a href="${href}" style="color:${BRAND.deep};font-weight:600;text-decoration:none">${escape(label)}</a>`;
  const links = [footLink(link("/support"), "Help and support"), footLink(account, "Your account"), ...SOCIAL.map((s) => footLink(s.url, s.name))].join(`<span style="color:${BRAND.line}">&nbsp;&nbsp;|&nbsp;&nbsp;</span>`);
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light"><title>${escape(email.subject)}</title></head>
<body style="margin:0;padding:0;background:${BRAND.page};font-family:${FONT};-webkit-font-smoothing:antialiased">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escape(preheader(email.text))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${BRAND.page}"><tr><td align="center" style="padding:36px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px">
<tr><td style="background:${BRAND.deep};background-image:linear-gradient(135deg,${BRAND.teal} 0%,${BRAND.deep} 100%);border-radius:16px 16px 0 0;padding:22px 32px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="vertical-align:middle;width:44px"><img src="cid:${LOGO_CID}" width="40" height="40" alt="" style="display:block;border:0"></td>
<td style="vertical-align:middle;padding-left:12px;font-family:${FONT};font-size:21px;font-weight:800;color:#ffffff;letter-spacing:-0.3px">StudyNest</td>
<td align="right" style="vertical-align:middle;font-family:${FONT};font-size:12px;font-weight:600;color:#D5EEF1;letter-spacing:0.4px">Search. Match. Move In.</td>
</tr></table></td></tr>
<tr><td style="background:#ffffff;padding:36px 36px 12px;border-left:1px solid ${BRAND.line};border-right:1px solid ${BRAND.line};font-family:${FONT}">
<h1 style="margin:0 0 6px;font-family:${FONT};font-size:24px;line-height:1.3;font-weight:800;color:${BRAND.ink};letter-spacing:-0.4px">${escape(email.subject.replace(/^StudyNest:\s*/, ""))}</h1>
<div style="width:48px;height:4px;border-radius:4px;background:${BRAND.teal};margin:0 0 24px;line-height:4px;font-size:0">&nbsp;</div>
${styleFragment(email.html)}</td></tr>
<tr><td style="background:#ffffff;border:1px solid ${BRAND.line};border-top:0;border-radius:0 0 16px 16px;padding:8px 36px 32px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="background:${BRAND.soft};border:1px solid #D5EEF1;border-radius:12px;padding:16px 18px;font-family:${FONT};font-size:13px;line-height:1.6;color:${BRAND.muted}">
<strong style="color:${BRAND.deep}">Staying safe:</strong> our links only ever go to ${escape(host)}. We'll never ask for your password or a sign-in code, and we never ask you to pay outside StudyNest.
</td></tr></table></td></tr>
<tr><td align="center" style="padding:24px 24px 8px;${muted}">${links}</td></tr>
<tr><td align="center" style="padding:4px 24px 8px;${muted}">
${escape(companyLine())}<br>
Student accommodation across Australia<br>
You're getting this because of your StudyNest account.
</td></tr>
</table></td></tr></table></body></html>`;
  const text = `${email.text}\n\n--\n${companyLine()}\nStudent accommodation across Australia\nOur links only ever go to ${host}. We'll never ask for your password or a sign-in code.\nHelp: ${link("/support")}\nManage your account: ${account}`;
  return { ...email, html, text };
}
