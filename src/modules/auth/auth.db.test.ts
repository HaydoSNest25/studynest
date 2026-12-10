import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { auditLog, users } from "@/db/schema";
import type { Email } from "@/modules/email/send-email";
import { resetAndMigrate } from "../../../tests/db-setup";
import { createAuth, type Auth } from "./auth";
import { getRoles, grantRole } from "./roles";

let db: Database;
let close: () => Promise<void>;
let auth: Auth;
const outbox: Email[] = [];
const password = "correct horse battery staple";

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  auth = createAuth({
    db,
    config: { secret: "test-secret-at-least-32-characters-long!!", baseUrl: "http://localhost:3000" },
    sendEmail: async (email) => {
      outbox.push(email);
    },
  });
});
afterAll(async () => close());
beforeEach(() => {
  outbox.length = 0;
});

async function signUp(email: string, accountType: string) {
  // accountType is our own field, read by the sign-up hook.
  const body = { name: "Test Person", email, password, accountType } as { name: string; email: string; password: string };
  return auth.api.signUpEmail({ body });
}

function linkFrom(email: Email | undefined): URL {
  const match = email?.text.match(/https?:\/\/\S+/);
  if (!match) throw new Error("no link in email");
  return new URL(match[0]);
}

async function errorCode(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (e) {
    const err = e as { body?: { code?: string }; message?: string };
    return err.body?.code ?? err.message ?? "unknown";
  }
  throw new Error("expected the call to fail");
}

async function userId(email: string) {
  const [row] = await db.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = lower(${email})`);
  return row!.id;
}

describe("sign-up", () => {
  it("creates the account with the chosen role, no session, and sends a confirmation link", async () => {
    const result = await signUp("host1@example.com", "host");
    expect(result.token).toBeNull();
    const id = await userId("host1@example.com");
    expect(await getRoles(db, id)).toEqual(["host"]);
    expect(outbox).toHaveLength(1);
    expect(outbox[0]!.subject).toMatch(/Confirm/);
    const actions = await db.select({ action: auditLog.action }).from(auditLog).where(eq(auditLog.entityId, id));
    expect(actions.map((a) => a.action)).toEqual(expect.arrayContaining(["user.created", "role.granted"]));
  });

  it("never grants staff or admin from the sign-up form", async () => {
    await signUp("sneaky@example.com", "admin");
    expect(await getRoles(db, await userId("sneaky@example.com"))).toEqual([]);
  });

  it("rejects short passwords", async () => {
    const body = { name: "Short", email: "short@example.com", password: "tooshort" };
    expect(await errorCode(auth.api.signUpEmail({ body }))).toBe("PASSWORD_TOO_SHORT");
  });

  it("does not reveal an existing account: emails the owner instead", async () => {
    await signUp("student1@example.com", "student");
    outbox.length = 0;
    await signUp("STUDENT1@example.com", "student");
    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users)
      .where(sql`lower(${users.email}) = 'student1@example.com'`);
    expect(count).toBe(1);
    expect(outbox[0]?.subject).toMatch(/tried to sign up/);
  });
});

describe("sign-in", () => {
  it("refuses unconfirmed emails, then works after the link is used", async () => {
    await signUp("verify@example.com", "student");
    const link = linkFrom(outbox[0]);
    expect(await errorCode(auth.api.signInEmail({ body: { email: "verify@example.com", password } }))).toBe(
      "EMAIL_NOT_VERIFIED",
    );
    await auth.api.verifyEmail({ query: { token: link.searchParams.get("token")! } });
    const ok = await auth.api.signInEmail({ body: { email: "verify@example.com", password } });
    expect(ok.token).toBeTruthy();
  });

  it("rejects a wrong password", async () => {
    expect(await errorCode(auth.api.signInEmail({ body: { email: "verify@example.com", password: "wrong password!!" } }))).toBe(
      "INVALID_EMAIL_OR_PASSWORD",
    );
  });

  it("blocks suspended accounts even with the right password", async () => {
    await db.update(users).set({ status: "suspended" }).where(eq(users.id, await userId("verify@example.com")));
    const code = await errorCode(auth.api.signInEmail({ body: { email: "verify@example.com", password } }));
    expect(code).toMatch(/not active/);
    await db.update(users).set({ status: "active" }).where(eq(users.id, await userId("verify@example.com")));
  });

  it("resets a password by email link and signs out other devices", async () => {
    await auth.api.requestPasswordReset({ body: { email: "verify@example.com", redirectTo: "/reset-password" } });
    const link = linkFrom(outbox.at(-1));
    const token = link.pathname.split("/").at(-1)!;
    await auth.api.resetPassword({ body: { token, newPassword: "a brand new long password" } });
    expect(await errorCode(auth.api.signInEmail({ body: { email: "verify@example.com", password } }))).toBe(
      "INVALID_EMAIL_OR_PASSWORD",
    );
    const ok = await auth.api.signInEmail({ body: { email: "verify@example.com", password: "a brand new long password" } });
    expect(ok.token).toBeTruthy();
  });
});

describe("two-factor sign-in", () => {
  it("asks for an authenticator code once it is turned on", async () => {
    const email = "verify@example.com";
    const pw = "a brand new long password";
    const signIn = await auth.api.signInEmail({ body: { email, password: pw }, returnHeaders: true });
    const cookie = signIn.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    const headers = new Headers({ cookie });
    const enabled = await auth.api.enableTwoFactor({ body: { password: pw }, headers });
    if (enabled.method !== "totp") throw new Error("expected authenticator app setup");
    expect(enabled.totpURI).toMatch(/^otpauth:\/\/totp\/StudyNest/);
    expect(enabled.backupCodes).toHaveLength(10);
    // An authenticator app reads the base32 secret from the QR code; do the same here.
    const { base32 } = await import("@better-auth/utils/base32");
    const { createOTP } = await import("@better-auth/utils/otp");
    const encoded = new URL(enabled.totpURI).searchParams.get("secret")!;
    const code = await createOTP(new TextDecoder().decode(base32.decode(encoded))).totp();
    await auth.api.verifyTOTP({ body: { code }, headers });
    const [row] = await db.select({ on: users.twoFactorEnabled }).from(users).where(eq(users.id, await userId(email)));
    expect(row!.on).toBe(true);

    const next = await auth.api.signInEmail({ body: { email, password: pw } });
    expect(next).toMatchObject({ twoFactorRedirect: true });
    const actions = await db.select({ action: auditLog.action }).from(auditLog).where(eq(auditLog.entityId, await userId(email)));
    expect(actions.map((a) => a.action)).toContain("auth.two_factor_enabled");
  });
});

describe("roles", () => {
  it("records who granted a role and ignores duplicates", async () => {
    const id = await userId("host1@example.com");
    await grantRole(db, { userId: id, role: "staff", grantedBy: null, via: "test" });
    await grantRole(db, { userId: id, role: "staff", grantedBy: null, via: "test" });
    expect(await getRoles(db, id)).toEqual(["host", "staff"]);
    const grants = await db
      .select({ details: auditLog.details })
      .from(auditLog)
      .where(sql`${auditLog.entityId} = ${id} and ${auditLog.action} = 'role.granted'`);
    expect(grants).toHaveLength(2); // host at sign-up + staff once
  });
});
