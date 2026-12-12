"use server";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireUser, requireStaff } from "@/modules/auth/server";
import { BookingError, confirmPayment, getBooking, payerSchema, setPayer } from "@/modules/bookings/bookings";
import { checkoutClient, refunderClient } from "@/modules/bookings/server";
import { processRefunds, refundAfterEarlyEnd } from "@/modules/bookings/refunds";
import { stripeLogDetail } from "@/modules/payouts/stripe";
import { eq } from "drizzle-orm";
import { bookings, hostPayoutAccounts, users } from "@/db/schema";
import { confirmReceived, methodSchema, setPaymentMethod, studentSaysPaid } from "@/modules/bookings/offline";
import { answerChange, feeChangeSchema, proposeFee, proposeRent, rentChangeSchema, withdrawChange } from "@/modules/bookings/rates";
import { siteConfig } from "@/lib/site";
import { emailSender, teamNotifier } from "@/modules/email/server";
import { escapeHtml } from "@/modules/email/templates";
import { declineReference, referenceSchema, requestReference, writeReference } from "@/modules/stays/references";
import { cancelUnpaid, giveNotice, issueSchema, ISSUE_LABEL, noticeSchema, raiseIssue, reviewSchema, StayError, writeReview } from "@/modules/stays/stays";

export async function setPayerAction(form: FormData) {
  const me = await requireUser({ roles: ["student"] });
  const id = String(form.get("bookingId") ?? "");
  const back = (q: string): never => redirect(`/bookings/${encodeURIComponent(id)}?${q}#payer`);
  const parsed = payerSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return back(`error=${encodeURIComponent(parsed.error.issues[0]!.message)}`);
  try {
    await setPayer(getDb(), me.id, parsed.data);
  } catch (error) {
    if (error instanceof BookingError) return back(`error=${encodeURIComponent(error.message)}`);
    throw error;
  }
  back("payer=1");
}

/** "I've paid, check again": asks Stripe about the last payment page opened for this amount. */
export async function checkPaymentAction(form: FormData) {
  const me = await requireUser();
  const bookingId = Number(form.get("bookingId"));
  const chargeId = Number(form.get("chargeId"));
  const data = Number.isSafeInteger(bookingId) ? await getBooking(getDb(), me, bookingId) : null;
  if (!data || !data.charges.some((c) => c.id === chargeId)) redirect("/account");
  const checkout = checkoutClient();
  let paid = false;
  if (checkout) {
    try {
      paid = (await confirmPayment(getDb(), checkout, chargeId)).paid;
    } catch (error) {
      if (!(error instanceof BookingError)) console.error("Rent payment check failed:", stripeLogDetail(error));
    }
  }
  redirect(`/bookings/${bookingId}?${paid ? "paid=1" : "pending=1"}`);
}

// ---- Stays: notice, cancelling, reviews, problems (M24) ----

async function stayAction(form: FormData, anchor: string, run: (userId: string) => Promise<string>) {
  const me = await requireUser();
  const id = String(form.get("bookingId") ?? "");
  let q: string;
  try {
    q = await run(me.id);
  } catch (error) {
    if (error instanceof StayError || error instanceof BookingError) q = `error=${encodeURIComponent(error.message)}`;
    else throw error;
  }
  redirect(`/bookings/${encodeURIComponent(id)}?${q}#${anchor}`);
}

const fail = (message: string): never => {
  throw new StayError(message);
};

async function tell(userId: string, subject: string, text: string) {
  const send = emailSender("Booking email not sent");
  const [u] = await getDb().select({ email: users.email, name: users.name }).from(users).where(eq(users.id, userId));
  if (!send || !u) return;
  const first = u.name.split(" ")[0] ?? u.name;
  await send({ to: u.email, subject, text: `Hi ${first},\n\n${text}\n\nStudyNest`, html: `<p>Hi ${escapeHtml(first)},</p><p>${escapeHtml(text)}</p><p>StudyNest</p>` }).catch(() => console.error("Booking email not sent"));
}

export async function giveNoticeAction(form: FormData) {
  await stayAction(form, "notice", async (userId) => {
    const p = noticeSchema.safeParse(Object.fromEntries(form));
    if (!p.success) return fail(p.error.issues[0]!.message);
    const { booking, otherId } = await giveNotice(getDb(), userId, p.data);
    // Short stays paid up front: unused weeks go back to the student (D-072).
    const early = await refundAfterEarlyEnd(getDb(), userId, booking.id);
    const refunder = refunderClient();
    if (early.length && refunder) await processRefunds(getDb(), refunder, booking.id);
    const url = new URL(`/bookings/${booking.id}`, siteConfig().url).toString();
    await tell(otherId, "Notice given on a StudyNest stay", `Notice has been given on your stay. It now ends on ${booking.endsOn}. See the booking: ${url}`);
    return "notice=1";
  });
}

export async function cancelBookingAction(form: FormData) {
  await stayAction(form, "top", async (userId) => {
    const { otherId } = await cancelUnpaid(getDb(), userId, Number(form.get("bookingId")));
    await tell(otherId, "A StudyNest booking was cancelled", "A booking was cancelled before any rent was paid. Nothing was charged.");
    return "cancelled=1";
  });
}

export async function reviewAction(form: FormData) {
  await stayAction(form, "review", async (userId) => {
    const p = reviewSchema.safeParse(Object.fromEntries(form));
    if (!p.success) return fail(p.error.issues[0]!.message);
    const raw = Object.fromEntries([...form.entries()].filter(([k]) => k.startsWith("aspect_")));
    await writeReview(getDb(), userId, p.data, new Date(), raw);
    return "reviewed=1";
  });
}

// ---- Reference letters (D-059) ----

export async function requestReferenceAction(form: FormData) {
  await stayAction(form, "reference", async (userId) => {
    const { hostId, reference } = await requestReference(getDb(), userId, Number(form.get("bookingId")));
    const url = new URL(`/bookings/${reference.bookingId}#reference`, siteConfig().url).toString();
    await tell(hostId, "A student asked you for a reference", `A student you hosted has asked for a reference letter. You can write it (or say no) here: ${url}`);
    return "referenceAsked=1";
  });
}

export async function writeReferenceAction(form: FormData) {
  await stayAction(form, "reference", async (userId) => {
    const p = referenceSchema.safeParse(Object.fromEntries(form));
    if (!p.success) return fail(p.error.issues[0]!.message);
    const r = await writeReference(getDb(), userId, p.data);
    const url = new URL("/student/references", siteConfig().url).toString();
    await tell(r.studentId, "Your host wrote you a reference", `Your host has written you a reference letter. See it, print it or share it here: ${url}`);
    return "referenceSent=1";
  });
}

export async function declineReferenceAction(form: FormData) {
  await stayAction(form, "reference", async (userId) => {
    const r = await declineReference(getDb(), userId, Number(form.get("bookingId")));
    await tell(r.studentId, "About your reference request", "Your host has chosen not to write a reference for this stay. Reviews from your stay still count.");
    return "referenceDeclined=1";
  });
}

export async function raiseIssueAction(form: FormData) {
  await stayAction(form, "problem", async (userId) => {
    const p = issueSchema.safeParse(Object.fromEntries(form));
    if (!p.success) return fail(p.error.issues[0]!.message);
    const issue = await raiseIssue(getDb(), userId, p.data);
    const team = teamNotifier("Problem email not sent");
    if (team) {
      const url = new URL("/admin/problems", siteConfig().url).toString();
      const text = `A ${ISSUE_LABEL[issue.category].toLowerCase()} problem was reported on booking ${issue.bookingId}. Open the queue: ${url}`;
      await team.send({ to: team.to, subject: `Problem reported${issue.category === "safety" ? " (SAFETY)" : ""}`, text, html: `<p>${escapeHtml(text)}</p>` }).catch(() => console.error("Problem email not sent"));
    }
    return "problem=1";
  });
}

// ---- Paying outside Stripe, and lowering rent or fee (D-024) ----

export async function setMethodAction(form: FormData) {
  await stayAction(form, "method", async (userId) => {
    const p = methodSchema.safeParse(Object.fromEntries(form));
    if (!p.success) return fail(p.error.issues[0]!.message);
    const [acct] = await getDb().select({ ready: hostPayoutAccounts.chargesEnabled }).from(hostPayoutAccounts).innerJoin(bookings, eq(bookings.hostId, hostPayoutAccounts.userId)).where(eq(bookings.id, p.data.bookingId));
    await setPaymentMethod(getDb(), userId, p.data, acct?.ready === true);
    return "method=1";
  });
}

export async function saysPaidAction(form: FormData) {
  await stayAction(form, "pay-title", async (userId) => {
    const b = await studentSaysPaid(getDb(), userId, Number(form.get("chargeId")));
    await tell(b.hostId, "A student says they've paid rent", `A student says they've paid rent by ${b.paymentMethod === "centrepay" ? "Centrepay" : "bank transfer"}. When it arrives in your account, confirm it on the booking: ${new URL(`/bookings/${b.id}`, siteConfig().url)}`);
    return "said=1";
  });
}

export async function confirmReceivedAction(form: FormData) {
  const me = await requireUser();
  await stayAction(form, "pay-title", async () => {
    const out = await confirmReceived(getDb(), me, Number(form.get("chargeId")), String(form.get("receivedOn") ?? ""));
    await tell(out.booking.studentId, "Your rent payment was received", "Your host has confirmed your rent payment arrived. Thank you.");
    return "received=1";
  });
}

export async function proposeRentAction(form: FormData) {
  const me = await requireUser();
  await stayAction(form, "rates", async () => {
    const p = rentChangeSchema.safeParse(Object.fromEntries(form));
    if (!p.success) return fail(p.error.issues[0]!.message);
    const { otherId } = await proposeRent(getDb(), me, p.data);
    await tell(otherId, "Lower rent offered on your StudyNest booking", `Lower rent has been offered on your booking. Accept or decline it here: ${new URL(`/bookings/${p.data.bookingId}#rates`, siteConfig().url)}`);
    return "proposed=1";
  });
}

export async function proposeFeeAction(form: FormData) {
  const me = await requireStaff("money");
  await stayAction(form, "rates", async () => {
    const p = feeChangeSchema.safeParse(Object.fromEntries(form));
    if (!p.success) return fail(p.error.issues[0]!.message);
    const { otherId } = await proposeFee(getDb(), me, p.data);
    await tell(otherId, "StudyNest has offered you a lower fee", `StudyNest has offered a lower fee on one of your bookings. Accept it here: ${new URL(`/bookings/${p.data.bookingId}#rates`, siteConfig().url)}`);
    return "proposed=1";
  });
}

export async function answerChangeAction(form: FormData) {
  const me = await requireUser();
  await stayAction(form, "rates", async () => {
    const accept = form.get("answer") === "accept";
    const out = await answerChange(getDb(), me, Number(form.get("changeId")), accept);
    await tell(out.proposerId, accept ? "Your change was accepted" : "Your change was declined", `Your ${out.change.kind === "fee" ? "fee" : "rent"} change on booking ${out.booking.id} was ${accept ? "accepted" : "declined"}.`);
    return accept ? "accepted=1" : "declined=1";
  });
}

export async function withdrawChangeAction(form: FormData) {
  const me = await requireUser();
  await stayAction(form, "rates", async () => {
    await withdrawChange(getDb(), me, Number(form.get("changeId")));
    return "withdrawn=1";
  });
}
