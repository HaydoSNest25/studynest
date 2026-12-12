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
    html: `<p>Hi ${safeName},</p><p>${escapeHtml(intro)}</p><p><a href="${safeUrl}">${escapeHtml(action)}</a></p><p>${escapeHtml(outro)}</p><p>StudyNest</p>`,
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

export function changeEmailConfirmationEmail(to: string, name: string, newEmail: string, url: string): Email {
  return linkEmail(
    to,
    name,
    "Confirm your new StudyNest email address",
    `Someone asked to change the email address on your StudyNest account to ${newEmail}.`,
    "Yes, change my email",
    url,
    "This link expires in 1 hour. After you confirm, we'll send a link to the new address to finish. If it wasn't you, ignore this email, change your password and contact us.",
  );
}

/** A heads-up after account changes, so a person learns quickly if it wasn't them. */
export function accountChangedEmail(to: string, name: string, what: string, accountUrl: string): Email {
  return linkEmail(
    to,
    name,
    `Your StudyNest ${what} was changed`,
    `Your StudyNest ${what} was just changed.`,
    "Review your account",
    accountUrl,
    "If this was you, there's nothing to do. If it wasn't, reset your password straight away and contact us.",
  );
}

export function signInCodeEmail(to: string, name: string, code: string): Email {
  return {
    to,
    subject: `${code} is your StudyNest sign-in code`,
    text: `Hi ${name},\n\nYour StudyNest sign-in code is ${code}. It expires in 5 minutes.\n\nNever share this code with anyone, including our team. If you didn't just try to sign in, change your password straight away.\n\nStudyNest`,
    html: `<p>Hi ${escapeHtml(name)},</p><p>Your StudyNest sign-in code is</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">${escapeHtml(code)}</p><p>It expires in 5 minutes. Never share this code with anyone, including our team. If you didn't just try to sign in, change your password straight away.</p><p>StudyNest</p>`,
  };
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

// ---- Hosting (Phase 2) ----

export function hostDecisionEmail(
  to: string,
  name: string,
  status: "approved" | "changes_requested" | "declined",
  note: string | null,
  hostUrl: string,
): Email {
  const content = {
    approved: {
      subject: "You're approved to host with StudyNest",
      intro: "Good news: we've checked your details and you're approved to host with StudyNest.",
      action: "Open your hosting page",
      outro: "You can now add your rooms from your hosting page. We'll be in touch as we open to students in your town.",
    },
    changes_requested: {
      subject: "A few changes to your StudyNest hosting details",
      intro: "Thanks for your hosting application. Before we can approve it, we need a few changes.",
      action: "Update your details",
      outro: "Once you've made the changes, send your details again and we'll take another look.",
    },
    declined: {
      subject: "Your StudyNest hosting application",
      intro: "Thanks for applying to host with StudyNest. Unfortunately we can't approve your application.",
      action: "View your hosting page",
      outro: "If you have questions, reply through the contact form on our website.",
    },
  }[status];
  const noteText = note ? `\n\nNote from our team:\n${note}` : "";
  const noteHtml = note ? `<p><strong>Note from our team:</strong><br>${escapeHtml(note).replace(/\n/g, "<br>")}</p>` : "";
  const email = linkEmail(to, name, content.subject, content.intro, content.action, hostUrl, content.outro);
  return {
    ...email,
    text: email.text.replace(`${content.intro}\n\n`, `${content.intro}${noteText}\n\n`),
    html: email.html.replace(`<p>${escapeHtml(content.intro)}</p>`, `<p>${escapeHtml(content.intro)}</p>${noteHtml}`),
  };
}

// To the StudyNest team inbox. Name and town only; the details are in the admin area.
export function hostSubmittedEmail(to: string, hostName: string, town: string, reviewUrl: string): Email {
  return {
    to,
    subject: `New host to review: ${hostName} (${town})`,
    text: `${hostName} in ${town} has sent their hosting details for review.\n\n${reviewUrl}\n\nStudyNest`,
    html: `<p>${escapeHtml(hostName)} in ${escapeHtml(town)} has sent their hosting details for review.</p><p><a href="${escapeHtml(reviewUrl)}">Review in the admin area</a></p>`,
  };
}

export function listingDecisionEmail(
  to: string,
  name: string,
  title: string,
  status: "approved" | "changes_requested" | "rejected",
  note: string | null,
  url: string,
): Email {
  const content = {
    approved: {
      subject: `Your listing is approved: ${title}`,
      intro: `Your listing "${title}" has been checked and approved.`,
      outro: "We'll show it to students when StudyNest opens to students in your town.",
    },
    changes_requested: {
      subject: `Changes needed: ${title}`,
      intro: `Thanks for sending "${title}". Before we can approve it, we need a few changes.`,
      outro: "Once you've updated it, send it again and we'll take another look.",
    },
    rejected: {
      subject: `Your listing: ${title}`,
      intro: `Thanks for sending "${title}". Unfortunately we can't approve this listing.`,
      outro: "If you have questions, reply through the contact form on our website.",
    },
  }[status];
  const noteText = note ? `\n\nNote from our team:\n${note}` : "";
  const noteHtml = note ? `<p><strong>Note from our team:</strong><br>${escapeHtml(note).replace(/\n/g, "<br>")}</p>` : "";
  return {
    to,
    subject: content.subject,
    text: `Hi ${name},\n\n${content.intro}${noteText}\n\n${url}\n\n${content.outro}\n\nStudyNest`,
    html: `<p>Hi ${escapeHtml(name)},</p><p>${escapeHtml(content.intro)}</p>${noteHtml}<p><a href="${escapeHtml(url)}">Open your listing</a></p><p>${escapeHtml(content.outro)}</p><p>StudyNest</p>`,
  };
}

export function listingSubmittedEmail(to: string, hostName: string, title: string, town: string, reviewUrl: string): Email {
  return {
    to,
    subject: `New listing to review: ${title} (${town})`,
    text: `${hostName} sent a listing for review: "${title}" in ${town}.\n\n${reviewUrl}\n\nStudyNest`,
    html: `<p>${escapeHtml(hostName)} sent a listing for review: "${escapeHtml(title)}" in ${escapeHtml(town)}.</p><p><a href="${escapeHtml(reviewUrl)}">Review in the admin area</a></p>`,
  };
}

// Says there's a new message without quoting it: email isn't private enough for
// what people write, and it keeps conversations on StudyNest.
export function newMessageEmail(to: string, name: string, subject: string, url: string): Email {
  const outro = "For your safety, always keep conversations and payments on StudyNest.";
  return {
    to,
    subject: "You have a new message on StudyNest",
    text: `Hi ${name},\n\nThere's a new message in your conversation "${subject}".\n\n${url}\n\n${outro}\n\nStudyNest`,
    html: `<p>Hi ${escapeHtml(name)},</p><p>There's a new message in your conversation &ldquo;${escapeHtml(subject)}&rdquo;.</p><p><a href="${escapeHtml(url)}">Read and reply</a></p><p>${outro}</p><p>StudyNest</p>`,
  };
}

export function teamMessageEmail(to: string, from: string, subject: string, url: string): Email {
  return {
    to,
    subject: `New message from ${from}: ${subject}`,
    text: `${from} sent a message to the StudyNest team: "${subject}".\n\n${url}\n\nStudyNest`,
    html: `<p>${escapeHtml(from)} sent a message to the StudyNest team: &ldquo;${escapeHtml(subject)}&rdquo;.</p><p><a href="${escapeHtml(url)}">Open the inbox</a></p>`,
  };
}

export function studentCodeEmail(to: string, name: string, code: string): Email {
  const text = `Hi ${name},\n\nYour StudyNest student email code is ${code}.\n\nIt works for 30 minutes. If you didn't ask for it, you can ignore this email.\n\nStudyNest`;
  return {
    to,
    subject: `${code} is your StudyNest student code`,
    text,
    html: `<p>Hi ${escapeHtml(name)},</p><p>Your StudyNest student email code is</p><p style="font-size:24px;font-weight:bold;letter-spacing:4px">${escapeHtml(code)}</p><p>It works for 30 minutes. If you didn't ask for it, you can ignore this email.</p><p>StudyNest</p>`,
  };
}

export function studentDocumentDecisionEmail(to: string, name: string, accepted: boolean, note: string | null, url: string): Email {
  const body = accepted
    ? "Our team checked your document and you're now a verified student on StudyNest. We've deleted the file."
    : `Our team couldn't verify you from the document you sent, and we've deleted the file.${note ? ` What to fix: ${note}` : ""}`;
  return {
    to,
    subject: accepted ? "You're a verified student on StudyNest" : "We couldn't verify your student document",
    text: `Hi ${name},\n\n${body}\n\n${url}\n\nStudyNest`,
    html: `<p>Hi ${escapeHtml(name)},</p><p>${escapeHtml(body)}</p><p><a href="${escapeHtml(url)}">${accepted ? "Find a room" : "Try again"}</a></p><p>StudyNest</p>`,
  };
}

export function newApplicationEmail(to: string, hostName: string, studentName: string, title: string, url: string): Email {
  return {
    to,
    subject: `New application from ${studentName}: ${title}`,
    text: `Hi ${hostName},\n\n${studentName} has applied to stay in "${title}".\n\n${url}\n\nFor your safety, keep conversations and payments on StudyNest.\n\nStudyNest`,
    html: `<p>Hi ${escapeHtml(hostName)},</p><p>${escapeHtml(studentName)} has applied to stay in &ldquo;${escapeHtml(title)}&rdquo;.</p><p><a href="${escapeHtml(url)}">See the application</a></p><p>For your safety, keep conversations and payments on StudyNest.</p><p>StudyNest</p>`,
  };
}

export function applicationDecisionEmail(to: string, name: string, title: string, shortlisted: boolean, url: string): Email {
  const body = shortlisted
    ? `Good news: the host has shortlisted your application for "${title}". They may message you with questions.`
    : `The host of "${title}" has chosen not to go ahead with your application this time. There are more rooms to look at.`;
  return {
    to,
    subject: shortlisted ? `You're shortlisted: ${title}` : `Update on your application: ${title}`,
    text: `Hi ${name},\n\n${body}\n\n${url}\n\nStudyNest`,
    html: `<p>Hi ${escapeHtml(name)},</p><p>${escapeHtml(body)}</p><p><a href="${escapeHtml(url)}">See your applications</a></p><p>StudyNest</p>`,
  };
}

export function offerEmail(to: string, name: string, title: string, url: string): Email {
  return {
    to,
    subject: `You have an offer: ${title}`,
    text: `Hi ${name},\n\nThe host of "${title}" has offered you the room and signed the agreement. Read it and sign within 7 days to accept.\n\n${url}\n\nStudyNest`,
    html: `<p>Hi ${escapeHtml(name)},</p><p>The host of &ldquo;${escapeHtml(title)}&rdquo; has offered you the room and signed the agreement. Read it and sign within 7 days to accept.</p><p><a href="${escapeHtml(url)}">Read the offer</a></p><p>StudyNest</p>`,
  };
}

export function agreementSignedEmail(to: string, name: string, title: string, url: string): Email {
  return {
    to,
    subject: `Agreement signed: ${title}`,
    text: `Hi ${name},\n\nThe agreement for "${title}" is now signed by both of you. You can read, print or save it here, along with each other's contact details:\n\n${url}\n\nStudyNest`,
    html: `<p>Hi ${escapeHtml(name)},</p><p>The agreement for &ldquo;${escapeHtml(title)}&rdquo; is now signed by both of you. You can read, print or save it, along with each other's contact details.</p><p><a href="${escapeHtml(url)}">Open the agreement</a></p><p>StudyNest</p>`,
  };
}

export function rentPaidEmail(to: string, name: string, title: string, amount: string, url: string): Email {
  return {
    to,
    subject: `Rent paid: ${title}`,
    text: `Hi ${name},\n\n${amount} rent for "${title}" has been paid into your Stripe account, less StudyNest's fee. Your receipts are in Payments. See the booking here:\n\n${url}\n\nStudyNest`,
    html: `<p>Hi ${escapeHtml(name)},</p><p>${escapeHtml(amount)} rent for &ldquo;${escapeHtml(title)}&rdquo; has been paid into your Stripe account, less StudyNest's fee. Your receipts are in Payments.</p><p><a href="${escapeHtml(url)}">Open the booking</a></p><p>StudyNest</p>`,
  };
}

// ---- Account deletion (D-034) ----
export function deletionRequestedEmail(to: string, name: string, accountUrl: string): Email {
  return linkEmail(
    to,
    name,
    "We've received your request to delete your StudyNest account",
    "We've received your request to delete your StudyNest account. Our team will do it within 30 days, and we'll email you when it's done.",
    "Changed your mind? Cancel it here",
    accountUrl,
    "We keep some records the law requires, such as bookings, payments and signed agreements, for 7 years, with your name removed. If you didn't ask for this, cancel it and change your password.",
  );
}

export function accountDeletedEmail(to: string, name: string): Email {
  return {
    to,
    subject: "Your StudyNest account has been deleted",
    text: `Hi ${name},\n\nYour StudyNest account has been deleted, as you asked. Your details, photos, documents and sign-in methods are gone.\n\nWe keep records the law requires (bookings, payments, receipts and signed agreements) for 7 years, linked to a closed account with your name removed.\n\nThanks for using StudyNest.\n\nStudyNest`,
    html: `<p>Hi ${escapeHtml(name)},</p><p>Your StudyNest account has been deleted, as you asked. Your details, photos, documents and sign-in methods are gone.</p><p>We keep records the law requires (bookings, payments, receipts and signed agreements) for 7 years, linked to a closed account with your name removed.</p><p>Thanks for using StudyNest.</p><p>StudyNest</p>`,
  };
}

export function deletionRefusedEmail(to: string, name: string, note: string, accountUrl: string): Email {
  const email = linkEmail(
    to,
    name,
    "About your request to delete your StudyNest account",
    "We can't delete your StudyNest account just yet.",
    "Open your account",
    accountUrl,
    "Once that's sorted, you can ask again from your account page.",
  );
  return {
    ...email,
    text: email.text.replace("just yet.\n\n", `just yet.\n\n${note}\n\n`),
    html: email.html.replace("just yet.</p>", `just yet.</p><p>${escapeHtml(note).replace(/\n/g, "<br>")}</p>`),
  };
}

// To the team inbox: account number only, no personal details.
export function teamDeletionEmail(to: string, accountNumber: string, url: string): Email {
  return {
    to,
    subject: `Account deletion requested: ${accountNumber}`,
    text: `Account ${accountNumber} has asked to be deleted. Please action it within 30 days.\n\n${url}\n\nStudyNest`,
    html: `<p>Account ${escapeHtml(accountNumber)} has asked to be deleted. Please action it within 30 days.</p><p><a href="${escapeHtml(url)}">Open deletion requests</a></p>`,
  };
}

// ---- Reminders (D-035) ----
const reminderOutro = "You can turn reminder emails off on your account page.";

export function rentDueEmail(to: string, name: string, title: string, amount: string, due: string, url: string): Email {
  return linkEmail(to, name, `Rent of ${amount} is due ${due}`, `A reminder that ${amount} rent for "${title}" is due on ${due}.`, "Pay or check your booking", url, reminderOutro);
}

export function rentOverdueEmail(to: string, name: string, title: string, amount: string, due: string, url: string): Email {
  return linkEmail(
    to,
    name,
    `Rent of ${amount} is overdue`,
    `${amount} rent for "${title}" was due on ${due} and we haven't seen it yet. If you've already paid, thank you, and you can ignore this.`,
    "Pay now",
    url,
    `If something's making it hard to pay, contact us early and we'll help you and your host work it out. ${reminderOutro}`,
  );
}

export function offerExpiringEmail(to: string, name: string, title: string, url: string): Email {
  return linkEmail(to, name, `Your offer for "${title}" expires soon`, `Your offer for "${title}" expires in less than 2 days. Read and sign it to keep the room.`, "Read the offer", url, reminderOutro);
}

export function bondLodgeEmail(to: string, name: string, title: string, amount: string, authority: string, by: string, url: string): Email {
  return linkEmail(
    to,
    name,
    `Lodge the ${amount} bond for "${title}"`,
    `The student paid you a bond of ${amount}. The law says it must be lodged with ${authority}. Please lodge it by ${by}, then record the bond number on the booking so the student can see it.`,
    "Record the bond number",
    url,
    "StudyNest never holds bonds. If you've already lodged it, just add the number.",
  );
}

// ---- Error digest to the team (D-038). Messages are already scrubbed of personal details. ----
export function errorDigestEmail(to: string, errors: { message: string; route: string; count: number }[], url: string): Email {
  const list = errors.slice(0, 20);
  const more = errors.length > list.length ? `\n…and ${errors.length - list.length} more.` : "";
  return {
    to,
    subject: `StudyNest: ${errors.length} new server error${errors.length === 1 ? "" : "s"}`,
    text: `New server errors since the last check:\n\n${list.map((e) => `- ${e.route} (${e.count}x): ${e.message}`).join("\n")}${more}\n\n${url}\n\nStudyNest`,
    html: `<p>New server errors since the last check:</p><ul>${list.map((e) => `<li><strong>${escapeHtml(e.route)}</strong> (${e.count}×): ${escapeHtml(e.message)}</li>`).join("")}</ul>${more ? `<p>${escapeHtml(more.trim())}</p>` : ""}<p><a href="${escapeHtml(url)}">Open the error list</a></p>`,
  };
}

export function securityDigestEmail(
  to: string,
  alerts: { level: string; title: string; detail: string; ip?: string }[],
  counts: Record<string, number>,
  url: string,
): Email {
  const lines = [
    `Failed sign-ins: ${counts.sign_in_failed ?? 0}`,
    `Wrong sign-in codes: ${counts.code_failed ?? 0}`,
    `Too many attempts: ${counts.rate_limited ?? 0}`,
    `Staff actions refused: ${counts.permission_denied ?? 0}`,
    `Blocked addresses trying again: ${counts.blocked_ip ?? 0}`,
  ];
  const alertText = alerts.length ? alerts.map((a) => `- [${a.level}] ${a.title}${a.ip ? ` (${a.ip})` : ""}: ${a.detail}`).join("\n") : "No attack patterns right now.";
  return {
    to,
    subject: alerts.some((a) => a.level === "high") ? "StudyNest security: please take a look" : "StudyNest security summary",
    text: `Last 24 hours:\n${lines.join("\n")}\n\n${alertText}\n\n${url}\n\nStudyNest`,
    html: `<p>Last 24 hours:</p><ul>${lines.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul>${alerts.length ? `<ul>${alerts.map((a) => `<li><strong>${escapeHtml(a.title)}</strong>${a.ip ? ` (${escapeHtml(a.ip)})` : ""}: ${escapeHtml(a.detail)}</li>`).join("")}</ul>` : "<p>No attack patterns right now.</p>"}<p><a href="${escapeHtml(url)}">Open the security monitor</a></p>`,
  };
}

export function staffTaskEmail(to: string, name: string, from: string, title: string, url: string): Email {
  return linkEmail(to, name, `New task from ${from}: ${title}`, `${from} gave you a task on StudyNest: "${title}".`, "Open your tasks", url, "You can mark it done or hand it to someone else from the same page.");
}
