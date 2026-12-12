import "server-only";
import { recordSecurityEvent } from "@/modules/security/events";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthEndpoint } from "better-auth/api";
import type { BetterAuthPlugin } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins/two-factor";
import { captcha } from "better-auth/plugins/captcha";
import { haveIBeenPwned } from "better-auth/plugins/haveibeenpwned";
import { CAPTCHA_ENDPOINTS } from "@/modules/security/captcha";
import { eq } from "drizzle-orm";
import type { Database } from "@/db/client";
import * as schema from "@/db/schema";
import type { AuthEnv } from "@/lib/env";
import type { SendEmail } from "@/modules/email/send-email";
import { existingAccountEmail, passwordResetEmail,
  changeEmailConfirmationEmail, signInCodeEmail, verificationEmail } from "@/modules/email/templates";
import type { SendSms } from "@/modules/sms/sms";
import { CODE_CHANNEL_HEADER, codeDestination, methodsFor } from "./second-step";
import { accountType, getRoles, grantRole } from "./roles";

export type AuthDeps = {
  db: Database;
  config: Pick<AuthEnv, "secret" | "baseUrl"> & Partial<Pick<AuthEnv, "ipAddress" | "captchaSecret" | "breachCheck" | "extraOrigins">>;
  sendEmail: SendEmail;
  /** Text messages for sign-in codes; leave out when Twilio isn't set up. */
  sendSms?: SendSms;
};

/**
 * GET /api/auth/two-factor/methods: during sign-in (after the password, before the
 * second step) tells the page which ways this person can finish, with masked
 * destinations. Uses the same signed cookie Better Auth's two-factor step uses.
 */
function signInMethods(db: Database, smsReady: boolean): BetterAuthPlugin {
  return {
    id: "studynest-sign-in-methods",
    endpoints: {
      signInMethods: createAuthEndpoint("/two-factor/methods", { method: "GET" }, async (ctx) => {
        const cookie = ctx.context.createAuthCookie("two_factor");
        const identifier = await ctx.getSignedCookie(cookie.name, ctx.context.secret);
        const pending = identifier ? await ctx.context.internalAdapter.findVerificationValue(identifier) : null;
        if (!pending || new Date(pending.expiresAt).getTime() <= Date.now()) {
          throw new APIError("UNAUTHORIZED", { message: "Your sign-in took too long. Please sign in again." });
        }
        const m = await methodsFor(db, pending.value);
        return ctx.json({ app: m.app, email: m.email, sms: smsReady ? m.sms : null });
      }),
    },
  };
}

const MINUTE = 60;
const DAY = 24 * 60 * MINUTE;

async function audit(db: Database, action: string, userId: string, details?: Record<string, unknown>) {
  await db.insert(schema.auditLog).values({ actorUserId: userId, action, entityType: "user", entityId: userId, details });
}

// Every login setting in one place. Better Auth handles password hashing (scrypt),
// sessions, email links and authenticator codes; this file decides the rules.
export function createAuth({ db, config, sendEmail, sendSms }: AuthDeps) {
  return betterAuth({
    appName: "StudyNest",
    secret: config.secret,
    baseURL: config.baseUrl,
    trustedOrigins: [config.baseUrl, ...(config.extraOrigins ?? [])],
    telemetry: { enabled: false },
    // Account changes go through our own pages (D-032), which check the password and the
    // rules (for example, a name matched to ID can't be changed). Not callable from browsers.
    disabledPaths: ["/update-user", "/change-email", "/change-password"],
    database: drizzleAdapter(db, {
      provider: "pg",
      usePlural: true,
      schema: {
        users: schema.users,
        sessions: schema.sessions,
        accounts: schema.accounts,
        verifications: schema.verifications,
        twoFactors: schema.twoFactors,
        rateLimits: schema.rateLimits,
      },
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: 60 * MINUTE,
      sendResetPassword: async ({ user, url }) => sendEmail(passwordResetEmail(user.email, user.name, url)),
      onPasswordReset: async ({ user }) => audit(db, "auth.password_reset", user.id),
      onExistingUserSignUp: async ({ user }) =>
        sendEmail(existingAccountEmail(user.email, user.name, `${config.baseUrl}/sign-in`)),
    },
    user: {
      // Changing email (D-032): first confirmed from the current inbox, then from the new one.
      changeEmail: {
        enabled: true,
        sendChangeEmailConfirmation: async ({ user, newEmail, url }) => sendEmail(changeEmailConfirmationEmail(user.email, user.name, newEmail, url)),
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      expiresIn: 60 * MINUTE,
      sendVerificationEmail: async ({ user, url }) => sendEmail(verificationEmail(user.email, user.name, url)),
    },
    session: {
      expiresIn: 7 * DAY,
      updateAge: DAY,
      // No cookie cache: every request checks the database, so a suspension or
      // "sign out everywhere" takes effect immediately.
      cookieCache: { enabled: false },
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      window: MINUTE,
      max: 100,
      customRules: {
        "/sign-in/email": { window: MINUTE, max: 5 },
        "/sign-up/email": { window: MINUTE, max: 5 },
        "/request-password-reset": { window: 5 * MINUTE, max: 3 },
        "/send-verification-email": { window: 5 * MINUTE, max: 3 },
        "/two-factor/*": { window: MINUTE, max: 5 },
      },
    },
    advanced: {
      cookiePrefix: "studynest",
      useSecureCookies: config.baseUrl.startsWith("https://"),
      // Rate limits are counted per visitor IP. Behind a proxy (Vercel, an AWS
      // load balancer) the real IP arrives in a header; see docs/DEPLOYMENT.md.
      ipAddress: {
        ipAddressHeaders: config.ipAddress?.headers ?? ["x-forwarded-for"],
        ...(config.ipAddress?.trustedProxies ? { trustedProxies: config.ipAddress.trustedProxies } : {}),
      },
    },
    databaseHooks: {
      user: {
        create: {
          // The sign-up form sends accountType (student or host). Anything else,
          // including "staff" or "admin", is ignored: those are granted only by an admin.
          after: async (user, ctx) => {
            const body = (ctx?.body ?? {}) as Record<string, unknown>;
            const chosen = accountType.safeParse(body.accountType);
            await audit(db, "user.created", user.id, { via: "sign-up" });
            if (chosen.success) {
              await grantRole(db, { userId: user.id, role: chosen.data, grantedBy: null, via: "sign-up" });
            }
          },
        },
        update: {
          after: async (user, ctx) => {
            const path = ctx?.path ?? "";
            if (path === "/two-factor/verify-totp" || path === "/two-factor/disable") {
              await audit(db, user.twoFactorEnabled ? "auth.two_factor_enabled" : "auth.two_factor_disabled", user.id);
            }
          },
        },
      },
      session: {
        create: {
          // Suspended or closed accounts cannot start a session, even with the right password.
          before: async (session) => {
            const [row] = await db
              .select({ status: schema.users.status })
              .from(schema.users)
              .where(eq(schema.users.id, session.userId));
            if (row?.status !== "active") {
              throw new APIError("FORBIDDEN", { message: "This account is not active. Please contact StudyNest." });
            }
          },
          after: async (session) => {
            await audit(db, "auth.signed_in", session.userId);
            // Staff and admin sign-ins show in the security monitor (D-048).
            const roles = await getRoles(db, session.userId);
            if (roles.includes("admin") || roles.includes("staff")) {
              await recordSecurityEvent(db, { type: "admin_signed_in", ip: session.ipAddress ?? null, userId: session.userId, detail: { browser: (session.userAgent ?? "").slice(0, 120) } });
            }
          },
        },
      },
    },
    plugins: [
      ...(config.breachCheck
        ? [haveIBeenPwned({ customPasswordCompromisedMessage: "That password has appeared in a known data breach, so it isn't safe. Please choose a different one." })]
        : []),
      twoFactor({
        issuer: "StudyNest",
        // Backup codes are shown once and stored encrypted.
        backupCodeOptions: { amount: 10, storeBackupCodes: "encrypted" },
        // Codes by email or text (D-030). Sent only to a way the person turned on;
        // anything else is refused, so these never weaken an authenticator app.
        otpOptions: {
          period: 5, // minutes
          storeOTP: "hashed",
          allowedAttempts: 5,
          sendOTP: async ({ user, otp }, ctx) => {
            const wanted = ctx?.headers?.get(CODE_CHANNEL_HEADER) ?? null;
            const to = await codeDestination(db, user.id, wanted);
            if (!to) throw new Error("No code sent: that way of signing in isn't turned on");
            if (to.channel === "sms") {
              if (!sendSms) throw new Error("No code sent: text messages aren't set up");
              await sendSms(to.to, `StudyNest sign-in code: ${otp}. It expires in 5 minutes. Never share it with anyone, including our team.`);
            } else {
              await sendEmail(signInCodeEmail(to.to, user.name, otp));
            }
            await audit(db, "auth.code_sent", user.id, { channel: to.channel });
          },
        },
      }),
      signInMethods(db, Boolean(sendSms)),
      // CAPTCHA on new accounts and password resets, when switched on (D-031). Sign-in itself
      // stays CAPTCHA-free: it already has rate limits and a second step.
      ...(config.captchaSecret
        ? [
            captcha({
              provider: "cloudflare-turnstile",
              secretKey: config.captchaSecret,
              endpoints: [...CAPTCHA_ENDPOINTS],
              allowedHostnames: [new URL(config.baseUrl).hostname],
            }),
          ]
        : []),
      nextCookies(), // must stay last
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
