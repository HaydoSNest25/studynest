"use server";
// Turning sign-in steps on and off (D-030). Better Auth keeps the overall
// "second step on" switch; we keep which ways (app, email, text) the person chose.
import { isAPIError } from "better-auth/api";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { authErrorMessage } from "@/modules/auth/messages";
import { getAuthSystem, requireUser, sessionHeaders } from "@/modules/auth/server";
import { anyMethod, confirmPhone, methodsFor, SecondStepError, setChannel, startPhoneCheck } from "@/modules/auth/second-step";
import { smsSender } from "@/modules/sms/server";
import { SmsError } from "@/modules/sms/sms";

export type StepState = { error?: string; ok?: string; phase?: "code"; masked?: string; attempt?: number } | null;

const str = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

function friendly(error: unknown): string | null {
  if (error instanceof SecondStepError) return error.message;
  if (error instanceof SmsError) return "We couldn't send a text to that number. Check it, or try again later.";
  if (isAPIError(error)) return authErrorMessage({ code: (error.body as { code?: string } | undefined)?.code, status: error.statusCode, message: error.message });
  return null;
}

/** Makes sure Better Auth asks for a second step, checking the password. */
async function switchOn(password: string, alreadyOn: boolean) {
  if (alreadyOn) {
    // Still check the password, so changes always need it.
    await getAuthSystem().auth.api.verifyPassword({ body: { password }, headers: await sessionHeaders() });
    return;
  }
  await getAuthSystem().auth.api.enableTwoFactor({ body: { password, method: "otp" }, headers: await sessionHeaders() });
}

/** After removing a way: if none is left, turn the second step off; otherwise keep it on. */
async function settle(userId: string, password: string) {
  const left = await methodsFor(getDb(), userId);
  const { auth } = getAuthSystem();
  const me = await requireUser({ allowMissingTwoFactor: true });
  if (!anyMethod(left) && me.twoFactorEnabled) await auth.api.disableTwoFactor({ body: { password }, headers: await sessionHeaders() });
  if (anyMethod(left) && !me.twoFactorEnabled) await auth.api.enableTwoFactor({ body: { password, method: "otp" }, headers: await sessionHeaders() });
}

async function run(fn: () => Promise<StepState>, previous: StepState): Promise<StepState> {
  try {
    const result = await fn();
    revalidatePath("/account/security");
    return { ...result, attempt: (previous?.attempt ?? 0) + 1 };
  } catch (error) {
    const message = friendly(error);
    if (message) return { error: message, phase: previous?.phase, masked: previous?.masked, attempt: (previous?.attempt ?? 0) + 1 };
    throw error;
  }
}

export async function emailCodesAction(previous: StepState, form: FormData): Promise<StepState> {
  const me = await requireUser({ allowMissingTwoFactor: true });
  const on = str(form, "on") === "yes";
  const password = str(form, "password");
  return run(async () => {
    if (on) {
      await switchOn(password, me.twoFactorEnabled);
      await setChannel(getDb(), me.id, "email", true);
      return { ok: "Email codes are on." };
    }
    await getAuthSystem().auth.api.verifyPassword({ body: { password }, headers: await sessionHeaders() });
    await setChannel(getDb(), me.id, "email", false);
    await settle(me.id, password);
    return { ok: "Email codes are off." };
  }, previous);
}

export async function sendPhoneCodeAction(previous: StepState, form: FormData): Promise<StepState> {
  const me = await requireUser({ allowMissingTwoFactor: true });
  const send = smsSender();
  if (!send) return { error: "Text messages aren't available yet." };
  return run(async () => {
    const { masked } = await startPhoneCheck(getDb(), me.id, str(form, "phone"), send);
    return { phase: "code", masked };
  }, previous);
}

export async function confirmPhoneAction(previous: StepState, form: FormData): Promise<StepState> {
  const me = await requireUser({ allowMissingTwoFactor: true });
  const password = str(form, "password");
  return run(async () => {
    // Check the password before using up the code.
    await getAuthSystem().auth.api.verifyPassword({ body: { password }, headers: await sessionHeaders() });
    await confirmPhone(getDb(), me.id, str(form, "code"));
    await switchOn(password, me.twoFactorEnabled);
    return { ok: "Text codes are on." };
  }, previous);
}

export async function smsOffAction(previous: StepState, form: FormData): Promise<StepState> {
  const me = await requireUser({ allowMissingTwoFactor: true });
  const password = str(form, "password");
  return run(async () => {
    await getAuthSystem().auth.api.verifyPassword({ body: { password }, headers: await sessionHeaders() });
    await setChannel(getDb(), me.id, "sms", false);
    await settle(me.id, password);
    return { ok: "Text codes are off and your number is removed." };
  }, previous);
}

export async function appOffAction(previous: StepState, form: FormData): Promise<StepState> {
  const me = await requireUser({ allowMissingTwoFactor: true });
  const password = str(form, "password");
  if (me.roles.includes("staff") || me.roles.includes("admin")) return { error: "Staff accounts must keep an authenticator app." };
  return run(async () => {
    const { auth } = getAuthSystem();
    await auth.api.disableTwoFactor({ body: { password }, headers: await sessionHeaders() });
    // Disabling removes the app; keep email or text codes if the person has them.
    const left = await methodsFor(getDb(), me.id);
    if (anyMethod(left)) await auth.api.enableTwoFactor({ body: { password, method: "otp" }, headers: await sessionHeaders() });
    return { ok: "Authenticator app removed." };
  }, previous);
}
