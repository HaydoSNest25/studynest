import { companyLine } from "@/lib/company";
// The branded frame around every email (D-033): teal header with the StudyNest mark,
// a white card, a big button for the main link, and a footer with safety advice.
// Table layout and inline styles, because many email apps ignore modern CSS.
import { LOGO_CID } from "./logo";
import type { Email } from "./send-email";

export const BRAND = { teal: "#027D8E", tealDark: "#015F6C", ink: "#18181B", muted: "#52525B", line: "#E4E4E7", page: "#F1F6F7" };
const FONT = "'Plus Jakarta Sans','Inter','Segoe UI',Helvetica,Arial,sans-serif";

const escape = (value: string) => value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function button(href: string, label: string) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0"><tr><td style="border-radius:999px;background:${BRAND.teal}"><a style="display:inline-block;padding:13px 28px;font-family:${FONT};font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:999px" href="${href}">${label}</a></td></tr></table>`;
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
  const account = new URL("/account", site).toString();
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>${escape(email.subject)}</title></head>
<body style="margin:0;padding:0;background:${BRAND.page};font-family:${FONT}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escape(preheader(email.text))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${BRAND.page}"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px">
<tr><td style="background:${BRAND.teal};background-image:linear-gradient(135deg,${BRAND.teal},${BRAND.tealDark});border-radius:20px 20px 0 0;padding:24px 32px">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="vertical-align:middle"><img src="cid:${LOGO_CID}" width="44" height="44" alt="" style="display:block;border:0"></td>
<td style="vertical-align:middle;padding-left:12px;font-family:${FONT};font-size:22px;font-weight:800;color:#ffffff;letter-spacing:-0.3px">StudyNest</td>
</tr></table></td></tr>
<tr><td style="background:#ffffff;padding:32px;border-left:1px solid ${BRAND.line};border-right:1px solid ${BRAND.line};font-family:${FONT}">${styleFragment(email.html)}</td></tr>
<tr><td style="background:#ffffff;border:1px solid ${BRAND.line};border-top:0;border-radius:0 0 20px 20px;padding:0 32px 28px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-top:1px solid ${BRAND.line};padding-top:20px;font-family:${FONT};font-size:13px;line-height:1.6;color:${BRAND.muted}">
<strong style="color:${BRAND.ink}">Staying safe:</strong> our links only ever go to ${escape(host)}. We'll never ask for your password or a sign-in code, and we never ask you to pay outside StudyNest.
</td></tr></table></td></tr>
<tr><td align="center" style="padding:20px 24px;font-family:${FONT};font-size:12px;line-height:1.6;color:${BRAND.muted}">
${escape(companyLine())}<br>
Student accommodation across Australia<br>
You're getting this because of your StudyNest account. <a href="${account}" style="color:${BRAND.muted}">Manage your account</a>
</td></tr>
</table></td></tr></table></body></html>`;
  const text = `${email.text}\n\n--\n${companyLine()}\nStudent accommodation across Australia\nOur links only ever go to ${host}. We'll never ask for your password or a sign-in code.\nManage your account: ${account}`;
  return { ...email, html, text };
}
