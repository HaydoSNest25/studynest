import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins/two-factor";
import { eq } from "drizzle-orm";
import type { Database } from "@/db/client";
import * as schema from "@/db/schema";
import type { AuthEnv } from "@/lib/env";
import type { SendEmail } from "@/modules/email/send-email";
import { existingAccountEmail, passwordResetEmail, verificationEmail } from "@/modules/email/templates";
import { accountType, grantRole } from "./roles";

export type AuthDeps = {
  db: Database;
  config: Pick<AuthEnv, "secret" | "baseUrl"> & Partial<Pick<AuthEnv, "ipAddress">>;
  sendEmail: SendEmail;
};

const MINUTE = 60;
const DAY = 24 * 60 * MINUTE;

async function audit(db: Database, action: string, userId: string, details?: Record<string, unknown>) {
  await db.insert(schema.auditLog).values({ actorUserId: userId, action, entityType: "user", entityId: userId, details });
}

// Every login setting in one place. Better Auth handles password hashing (scrypt),
// sessions, email links and authenticator codes; this file decides the rules.
export function createAuth({ db, config, sendEmail }: AuthDeps) {
  return betterAuth({
    appName: "StudyNest",
    secret: config.secret,
    baseURL: config.baseUrl,
    trustedOrigins: [config.baseUrl],
    telemetry: { enabled: false },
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
          after: async (session) => audit(db, "auth.signed_in", session.userId),
        },
      },
    },
    plugins: [
      twoFactor({
        issuer: "StudyNest",
        // Backup codes are shown once and stored encrypted.
        backupCodeOptions: { amount: 10, storeBackupCodes: "encrypted" },
      }),
      nextCookies(), // must stay last
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
