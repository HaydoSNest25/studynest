// Second sign-in step choices (D-030): an authenticator app, a code by email, or a
// code by text message. This file keeps the choices and confirms mobile numbers;
// Better Auth's two-factor plugin issues and checks the codes themselves.
import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { Database } from "@/db/client";
import { auditLog, phoneVerifications, twoFactors, users } from "@/db/schema";
import { enforce } from "@/modules/security/limits";
import { maskPhone, normaliseAuMobile, type SendSms } from "@/modules/sms/sms";

export class SecondStepError extends Error {}

/** Header the sign-in page sends to say where the code should go. Checked against what the person turned on. */
export const CODE_CHANNEL_HEADER = "x-studynest-code-channel";
export type CodeChannel = "email" | "sms";

const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5;

export function maskEmail(email: string): string {
  const [name, domain] = email.split("@");
  if (!name || !domain) return "your email";
  return `${name.slice(0, 1)}•••@${domain}`;
}

export type Methods = { app: boolean; email: string | null; sms: string | null };

/** Which second steps this person can use right now, with masked destinations. */
export async function methodsFor(db: Database, userId: string): Promise<Methods> {
  const [u] = await db
    .select({ email: users.email, mfaEmail: users.mfaEmail, mfaSms: users.mfaSms, phone: users.phoneNumber, phoneVerifiedAt: users.phoneVerifiedAt })
    .from(users)
    .where(eq(users.id, userId));
  if (!u) return { app: false, email: null, sms: null };
  const [app] = await db.select({ id: twoFactors.id }).from(twoFactors).where(and(eq(twoFactors.userId, userId), eq(twoFactors.verified, true))).limit(1);
  return {
    app: Boolean(app),
    email: u.mfaEmail ? maskEmail(u.email) : null,
    sms: u.mfaSms && u.phone && u.phoneVerifiedAt ? maskPhone(u.phone) : null,
  };
}

/** Where a sign-in code should go, or null if the person hasn't turned that way on. */
export async function codeDestination(db: Database, userId: string, wanted: string | null): Promise<{ channel: CodeChannel; to: string } | null> {
  const [u] = await db
    .select({ email: users.email, mfaEmail: users.mfaEmail, mfaSms: users.mfaSms, phone: users.phoneNumber, phoneVerifiedAt: users.phoneVerifiedAt })
    .from(users)
    .where(eq(users.id, userId));
  if (!u) return null;
  const sms = u.mfaSms && u.phone && u.phoneVerifiedAt ? u.phone : null;
  if (wanted === "sms") return sms ? { channel: "sms", to: sms } : null;
  if (wanted === "email") return u.mfaEmail ? { channel: "email", to: u.email } : null;
  // No preference given: email first, then text.
  if (u.mfaEmail) return { channel: "email", to: u.email };
  return sms ? { channel: "sms", to: sms } : null;
}

const hashCode = (userId: string, code: string) => createHash("sha256").update(`${userId}:${code}`).digest("hex");

/** Texts a 6-digit code to confirm a new mobile number. */
export async function startPhoneCheck(db: Database, userId: string, input: string, sendSms: SendSms, now = new Date()) {
  const phone = normaliseAuMobile(input);
  if (!phone) throw new SecondStepError("Enter an Australian mobile number, like 0412 345 678.");
  await enforce(db, "sms", userId, (m) => new SecondStepError(m), now);
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const expiresAt = new Date(now.getTime() + CODE_MINUTES * 60_000);
  await db
    .insert(phoneVerifications)
    .values({ userId, phoneNumber: phone, codeHash: hashCode(userId, code), attempts: 0, expiresAt })
    .onConflictDoUpdate({ target: phoneVerifications.userId, set: { phoneNumber: phone, codeHash: hashCode(userId, code), attempts: 0, expiresAt } });
  await sendSms(phone, `StudyNest code: ${code}. It expires in ${CODE_MINUTES} minutes. Never share it with anyone, including our team.`);
  return { masked: maskPhone(phone) };
}

/** Checks the texted code; on success the number is saved and text codes are switched on. */
export async function confirmPhone(db: Database, userId: string, code: string, now = new Date()) {
  // A wrong guess must be counted even though we then refuse, so the count is saved
  // before throwing (throwing inside the transaction would undo it).
  const outcome = await db.transaction(async (tx) => {
    const [row] = await tx.select().from(phoneVerifications).where(eq(phoneVerifications.userId, userId)).for("update");
    if (!row || row.expiresAt <= now) return { error: "That code has expired. Send a new one." } as const;
    if (row.attempts >= MAX_ATTEMPTS) return { error: "Too many wrong codes. Send a new one." } as const;
    const given = Buffer.from(hashCode(userId, code.trim()));
    const expected = Buffer.from(row.codeHash);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
      await tx.update(phoneVerifications).set({ attempts: row.attempts + 1 }).where(eq(phoneVerifications.userId, userId));
      return { error: "That code isn't right. Check the text and try again." } as const;
    }
    await tx.delete(phoneVerifications).where(eq(phoneVerifications.userId, userId));
    await tx.update(users).set({ phoneNumber: row.phoneNumber, phoneVerifiedAt: now, mfaSms: true, updatedAt: now }).where(eq(users.id, userId));
    await tx.insert(auditLog).values({ actorUserId: userId, action: "auth.sms_codes_on", entityType: "user", entityId: userId });
    return { masked: maskPhone(row.phoneNumber) } as const;
  });
  if ("error" in outcome) throw new SecondStepError(outcome.error);
  return outcome;
}

/** Switches email or text codes on or off. Turning text codes on needs a confirmed number. */
export async function setChannel(db: Database, userId: string, channel: CodeChannel, on: boolean, now = new Date()) {
  await db.transaction(async (tx) => {
    if (channel === "sms" && on) {
      const [u] = await tx.select({ v: users.phoneVerifiedAt }).from(users).where(eq(users.id, userId));
      if (!u?.v) throw new SecondStepError("Confirm your mobile number first.");
    }
    await tx
      .update(users)
      .set({ ...(channel === "email" ? { mfaEmail: on } : { mfaSms: on, ...(on ? {} : { phoneNumber: null, phoneVerifiedAt: null }) }), updatedAt: now })
      .where(eq(users.id, userId));
    await tx.insert(auditLog).values({ actorUserId: userId, action: `auth.${channel}_codes_${on ? "on" : "off"}`, entityType: "user", entityId: userId });
  });
}

export const anyMethod = (m: Methods) => m.app || Boolean(m.email) || Boolean(m.sms);
