"use server";
// Cancel and refund buttons (D-072).
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { formatAud } from "@/lib/money";
import { siteConfig } from "@/lib/site";
import { requireStaff, requireUser } from "@/modules/auth/server";
import { emailSender, teamNotifier } from "@/modules/email/server";
import { escapeHtml } from "@/modules/email/templates";
import { refunderClient } from "@/modules/bookings/server";
import {
  answerRefund,
  hostCancel,
  hostCancelSchema,
  hostPaidRefund,
  processRefunds,
  RefundError,
  retryRefund,
  staffRefund,
  staffRefundSchema,
  studentCancel,
} from "@/modules/bookings/refunds";

async function run(bookingId: string, anchor: string, work: () => Promise<string>) {
  let q: string;
  try {
    q = await work();
  } catch (error) {
    if (error instanceof RefundError) q = `error=${encodeURIComponent(error.message)}`;
    else throw error;
  }
  redirect(`/bookings/${encodeURIComponent(bookingId)}?${q}#${anchor}`);
}

async function tell(userId: string, subject: string, text: string) {
  const send = emailSender("Refund email not sent");
  const [u] = await getDb().select({ email: users.email, name: users.name }).from(users).where(eq(users.id, userId));
  if (!send || !u) return;
  const first = u.name.split(" ")[0] ?? u.name;
  await send({ to: u.email, subject, text: `Hi ${first},\n\n${text}\n\nStudyNest`, html: `<p>Hi ${escapeHtml(first)},</p><p>${escapeHtml(text)}</p><p>StudyNest</p>` }).catch(() => console.error("Refund email not sent"));
}

const bookingUrl = (id: number) => new URL(`/bookings/${id}`, siteConfig().url).toString();

/** Sends card refunds now. Without Stripe set up they wait for staff, who are told. */
async function send(bookingId: number) {
  const refunder = refunderClient();
  if (!refunder) return { done: 0, failed: 0 };
  return processRefunds(getDb(), refunder, bookingId);
}

export async function studentCancelAction(form: FormData) {
  const me = await requireUser({ roles: ["student"] });
  const id = String(form.get("bookingId") ?? "");
  await run(id, "cancel", async () => {
    if (form.get("confirm") !== "yes") throw new RefundError("Tick the box to confirm you want to cancel.");
    const { booking, quote } = await studentCancel(getDb(), me.id, Number(id));
    await send(booking.id);
    const offline = booking.paymentMethod !== "card";
    await tell(
      booking.hostId,
      "A student cancelled their StudyNest booking",
      `The student cancelled before move-in. Under the cancellation policy you keep ${formatAud(quote.keepCents)} and ${formatAud(quote.refundCents)} goes back to the student.${offline && quote.refundCents > 0 ? " They paid you directly, so please pay this back and mark it paid on the booking." : ""} See the booking: ${bookingUrl(booking.id)}`,
    );
    return "cancelled=1";
  });
}

export async function hostCancelAction(form: FormData) {
  const me = await requireUser({ roles: ["host"] });
  const id = String(form.get("bookingId") ?? "");
  await run(id, "cancel", async () => {
    const p = hostCancelSchema.safeParse(Object.fromEntries(form));
    if (!p.success) throw new RefundError(p.error.issues[0]!.message);
    if (form.get("confirm") !== "yes") throw new RefundError("Tick the box to confirm you want to cancel.");
    const { booking, pausedRooms, earlierThisYear } = await hostCancel(getDb(), me.id, p.data);
    await send(booking.id);
    await tell(
      booking.studentId,
      "Your host cancelled your StudyNest booking",
      `We're sorry: your host cancelled your booking before move-in. Everything you paid is being refunded in full. Our team will contact you to help find another room. See the booking: ${bookingUrl(booking.id)}`,
    );
    const team = teamNotifier();
    const text = `A host cancelled a confirmed booking. ${pausedRooms} room(s) paused for a check. Earlier host cancellations in the last 12 months: ${earlierThisYear}. Reason: ${p.data.reason}\n${bookingUrl(booking.id)}`;
    if (team) await team.send({ to: team.to, subject: `Host cancelled booking ${booking.id}`, text, html: `<p>${escapeHtml(text)}</p>` }).catch(() => console.error("Team email not sent"));
    return "cancelled=1";
  });
}

export async function staffRefundAction(form: FormData) {
  const me = await requireStaff("money");
  const id = String(form.get("bookingId") ?? "");
  await run(id, "refunds", async () => {
    const p = staffRefundSchema.safeParse(Object.fromEntries(form));
    if (!p.success) throw new RefundError(p.error.issues[0]!.message);
    const { booking, needsSecond } = await staffRefund(getDb(), me, p.data);
    if (needsSecond) return "refund=approval";
    await send(booking.id);
    await tell(booking.studentId, "A refund from your StudyNest booking", `${formatAud(p.data.amount)} is being refunded to you. Reason: ${p.data.reason}. See the booking: ${bookingUrl(booking.id)}`);
    return "refund=1";
  });
}

export async function answerRefundAction(form: FormData) {
  const me = await requireStaff("money");
  const id = String(form.get("bookingId") ?? "");
  await run(id, "refunds", async () => {
    const approve = form.get("answer") === "approve";
    const { booking, refunds } = await answerRefund(getDb(), me, Number(form.get("refundId")), approve);
    if (!approve) return "refund=declined";
    await send(booking.id);
    const total = refunds.reduce((s, r) => s + r.amountCents, 0);
    await tell(booking.studentId, "A refund from your StudyNest booking", `${formatAud(total)} is being refunded to you. See the booking: ${bookingUrl(booking.id)}`);
    return "refund=1";
  });
}

export async function retryRefundAction(form: FormData) {
  const me = await requireStaff("money");
  const id = String(form.get("bookingId") ?? "");
  await run(id, "refunds", async () => {
    const r = await retryRefund(getDb(), me, Number(form.get("refundId")));
    if (!refunderClient()) throw new RefundError("Card refunds aren't switched on: STRIPE_SECRET_KEY isn't set.");
    const out = await send(r.bookingId);
    return out.failed ? `error=${encodeURIComponent("Stripe refused the refund again. See the reason below.")}` : "refund=1";
  });
}

export async function hostPaidRefundAction(form: FormData) {
  const me = await requireUser();
  const id = String(form.get("bookingId") ?? "");
  await run(id, "refunds", async () => {
    const { booking, refund } = await hostPaidRefund(getDb(), me, Number(form.get("refundId")), String(form.get("paidOn") ?? ""));
    await tell(booking.studentId, "Your host says they've paid your refund", `Your host says they paid back ${formatAud(refund.amountCents)}. If it hasn't arrived within 3 business days, report a problem on the booking: ${bookingUrl(booking.id)}`);
    return "refund=paid";
  });
}
