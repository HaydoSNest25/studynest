import type { Email } from "./send-email";

export const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function linkEmail(to: string, name: string, subject: string, intro: string, action: string, url: string, outro: string): Email {
  const safeName = escapeHtml(name);
  const safeUrl = escapeHtml(url);
  return {
    to,
    subject,
    text: `Hi ${name},\n\n${intro}\n\n${url}\n\n${outro}\n\nStudyNest`,
    html: `<p>Hi ${safeName},</p><p>${intro}</p><p><a href="${safeUrl}">${action}</a></p><p>${outro}</p><p>StudyNest</p>`,
  };
}

export function verificationEmail(to: string, name: string, url: string): Email {
  return linkEmail(
    to,
    name,
    "Confirm your StudyNest email",
    "Please confirm your email address to finish setting up your StudyNest account.",
    "Confirm my email",
    url,
    "This link expires in 1 hour. If you didn't create an account, you can ignore this email.",
  );
}

export function passwordResetEmail(to: string, name: string, url: string): Email {
  return linkEmail(
    to,
    name,
    "Reset your StudyNest password",
    "Someone asked to reset the password for your StudyNest account.",
    "Choose a new password",
    url,
    "This link expires in 1 hour. If it wasn't you, ignore this email and your password stays the same.",
  );
}

// Sent instead of a second account when someone signs up with an email that is
// already registered, so the sign-up form never reveals who has an account.
export function existingAccountEmail(to: string, name: string, signInUrl: string): Email {
  return linkEmail(
    to,
    name,
    "Someone tried to sign up with your email",
    "Someone tried to create a StudyNest account with this email address, but you already have one.",
    "Sign in to StudyNest",
    signInUrl,
    "If this was you, sign in instead (or reset your password). If not, you can ignore this email.",
  );
}
