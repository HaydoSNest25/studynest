"use server";
// Changing your own name, email and password (D-032). Every change re-checks who is
// signed in; email and password changes also need the current password.
import { isAPIError } from "better-auth/api";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { siteConfig } from "@/lib/site";
import { AccountError, changeName } from "@/modules/auth/account";
import { authErrorMessage } from "@/modules/auth/messages";
import { getAuthSystem, requireUser, sessionHeaders } from "@/modules/auth/server";
import { auditLog, users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { emailSender, teamNotifier } from "@/modules/email/server";
import { cancelDeletion, DeletionError, requestDeletion } from "@/modules/accounts/deletion";
import { billingSchema, saveBillingDetails } from "@/modules/billing/billing";
import { accountChangedEmail, deletionRequestedEmail, teamDeletionEmail } from "@/modules/email/templates";

export type AccountState = { error?: string; ok?: string; attempt: number } | null;

const audit = (userId: string, action: string) => getDb().insert(auditLog).values({ actorUserId: userId, action, entityType: "user", entityId: userId });
const str = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const next = (previous: AccountState) => (previous?.attempt ?? 0) + 1;

function friendly(error: unknown): string | null {
  if (error instanceof AccountError) return error.message;
  if (isAPIError(error)) {
    if (error.message === "Email is the same") return "That's already your email address.";
    return authErrorMessage({ code: (error.body as { code?: string } | undefined)?.code, status: error.statusCode, message: error.message });
  }
  return null;
}

async function notify(to: string, name: string, what: string) {
  await emailSender("Account change email not sent")?.(accountChangedEmail(to, name, what, new URL("/account", siteConfig().url).toString())).catch(() => {});
}

export async function changeNameAction(previous: AccountState, form: FormData): Promise<AccountState> {
  const me = await requireUser({ allowMissingTwoFactor: true });
  try {
    await changeName(getDb(), me.id, str(form, "name"));
  } catch (error) {
    const message = friendly(error);
    if (message) return { error: message, attempt: next(previous) };
    throw error;
  }
  revalidatePath("/account");
  return { ok: "Name saved.", attempt: next(previous) };
}

export async function changeEmailAction(previous: AccountState, form: FormData): Promise<AccountState> {
  const me = await requireUser({ allowMissingTwoFactor: true });
  const newEmail = str(form, "email").toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail) || newEmail.length > 254) return { error: "That doesn't look like an email address.", attempt: next(previous) };
  try {
    const { auth } = getAuthSystem();
    const headers = await sessionHeaders();
    await auth.api.verifyPassword({ body: { password: str(form, "password") }, headers });
    await auth.api.changeEmail({ body: { newEmail, callbackURL: "/account?email=changed" }, headers });
  } catch (error) {
    const message = friendly(error);
    if (message) return { error: message, attempt: next(previous) };
    throw error;
  }
  await audit(me.id, "account.email_change_requested");
  // Same message whether or not the new address is taken, so this can't find other people's accounts.
  return { ok: `We've emailed ${me.email}. Click the link there to approve the change, then confirm from the new address.`, attempt: next(previous) };
}

export async function changePasswordAction(previous: AccountState, form: FormData): Promise<AccountState> {
  const me = await requireUser({ allowMissingTwoFactor: true });
  const newPassword = String(form.get("newPassword") ?? "");
  if (newPassword !== String(form.get("confirmPassword") ?? "")) return { error: "The new passwords don't match.", attempt: next(previous) };
  try {
    await getAuthSystem().auth.api.changePassword({
      body: { currentPassword: String(form.get("currentPassword") ?? ""), newPassword, revokeOtherSessions: true },
      headers: await sessionHeaders(),
    });
  } catch (error) {
    const message = friendly(error);
    if (message) return { error: message, attempt: next(previous) };
    throw error;
  }
  await audit(me.id, "account.password_changed");
  await notify(me.email, me.name, "password");
  return { ok: "Password changed. You've been signed out on your other devices.", attempt: next(previous) };
}

// ---- Deleting your account (D-034) ----
export async function requestDeletionAction(previous: AccountState, form: FormData): Promise<AccountState> {
  const me = await requireUser({ allowMissingTwoFactor: true });
  if (form.get("understand") !== "on") return { error: "Tick the box to show you understand what happens.", attempt: next(previous) };
  let request;
  try {
    await getAuthSystem().auth.api.verifyPassword({ body: { password: str(form, "password") }, headers: await sessionHeaders() });
    request = await requestDeletion(getDb(), me.id, str(form, "reason"));
  } catch (error) {
    if (error instanceof DeletionError) return { error: error.message, attempt: next(previous) };
    const message = friendly(error);
    if (message) return { error: message, attempt: next(previous) };
    throw error;
  }
  const site = siteConfig().url;
  const send = emailSender("Deletion email not sent");
  await send?.(deletionRequestedEmail(me.email, me.name, new URL("/account#delete", site).toString())).catch(() => {});
  const team = teamNotifier("Deletion team email not sent");
  if (team && request.accountNumber) await team.send(teamDeletionEmail(team.to, request.accountNumber, new URL("/admin/deletions", site).toString())).catch(() => {});
  revalidatePath("/account");
  return { ok: "Request sent. We'll delete your account within 30 days and email you when it's done.", attempt: next(previous) };
}

export async function cancelDeletionAction(previous: AccountState): Promise<AccountState> {
  const me = await requireUser({ allowMissingTwoFactor: true });
  try {
    await cancelDeletion(getDb(), me.id);
  } catch (error) {
    if (error instanceof DeletionError) return { error: error.message, attempt: next(previous) };
    throw error;
  }
  revalidatePath("/account");
  return { ok: "Cancelled. Your account stays open.", attempt: next(previous) };
}

// ---- Reminder emails on or off (D-035) ----
export async function setRemindersAction(form: FormData) {
  const me = await requireUser({ allowMissingTwoFactor: true });
  const on = form.get("on") === "yes";
  await getDb().update(users).set({ emailReminders: on, updatedAt: new Date() }).where(eq(users.id, me.id));
  revalidatePath("/account");
}

export async function saveBillingAction(previous: AccountState, form: FormData): Promise<AccountState> {
  const me = await requireUser();
  const parsed = billingSchema.safeParse({ legalName: str(form, "legalName"), abn: str(form, "abn"), address: str(form, "address") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the details and try again.", attempt: next(previous) };
  await saveBillingDetails(getDb(), me.id, parsed.data);
  revalidatePath("/account");
  return { ok: "Invoice details saved. New receipts and invoices will show them.", attempt: next(previous) };
}
