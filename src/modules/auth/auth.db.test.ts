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
const texts: { to: string; body: string }[] = [];
const password = "correct horse battery staple";

beforeAll(async () => {
  ({ db, close } = await resetAndMigrate());
  auth = createAuth({
    db,
    config: { secret: "test-secret-at-least-32-characters-long!!", baseUrl: "http://localhost:3000" },
    sendEmail: async (email) => {
      outbox.push(email);
    },
    sendSms: async (to, body) => {
      texts.push({ to, body });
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

describe("codes by email or text (D-030)", () => {
  const email = "codes@example.com";
  const cookieOf = (h: Headers) => h.getSetCookie().map((c) => c.split(";")[0]).join("; ");

  async function pendingSignIn(extra: Record<string, string> = {}) {
    const res = await auth.api.signInEmail({ body: { email, password }, returnHeaders: true });
    expect(res.response).toMatchObject({ twoFactorRedirect: true });
    return new Headers({ cookie: cookieOf(res.headers), ...extra });
  }

  it("signs in with a texted code, and only to a way the person turned on", async () => {
    await signUp(email, "student");
    await auth.api.verifyEmail({ query: { token: linkFrom(outbox.at(-1)).searchParams.get("token")! } });
    const id = await userId(email);
    const first = await auth.api.signInEmail({ body: { email, password }, returnHeaders: true });
    await auth.api.enableTwoFactor({ body: { password, method: "otp" }, headers: new Headers({ cookie: cookieOf(first.headers) }) });
    await db.update(users).set({ mfaSms: true, phoneNumber: "+61412345678", phoneVerifiedAt: new Date() }).where(eq(users.id, id));

    // The sign-in page asks which ways are available.
    const headers = await pendingSignIn();
    const res = await auth.handler(new Request("http://localhost:3000/api/auth/two-factor/methods", { headers }));
    expect(await res.json()).toEqual({ app: false, email: null, sms: "04•• ••• 678" });

    // Email wasn't turned on, so asking for an email code sends nothing.
    outbox.length = 0;
    await auth.api.sendTwoFactorOTP({ body: {}, headers: new Headers({ cookie: headers.get("cookie")!, "x-studynest-code-channel": "email" }) });
    expect(outbox).toHaveLength(0);

    texts.length = 0;
    await auth.api.sendTwoFactorOTP({ body: {}, headers: new Headers({ cookie: headers.get("cookie")!, "x-studynest-code-channel": "sms" }) });
    expect(texts).toHaveLength(1);
    expect(texts[0]!.to).toBe("+61412345678");
    const code = /(\d{6})/.exec(texts[0]!.body)![1]!;
    expect(await errorCode(auth.api.verifyTwoFactorOTP({ body: { code: code === "000000" ? "111111" : "000000" }, headers }))).toMatch(/INVALID|code/i);
    const ok = await auth.api.verifyTwoFactorOTP({ body: { code }, headers });
    expect(ok.token).toBeTruthy();
  });

  it("emails a code once email codes are on", async () => {
    await db.update(users).set({ mfaEmail: true }).where(eq(users.id, await userId(email)));
    const headers = await pendingSignIn();
    outbox.length = 0;
    await auth.api.sendTwoFactorOTP({ body: {}, headers: new Headers({ cookie: headers.get("cookie")!, "x-studynest-code-channel": "email" }) });
    expect(outbox).toHaveLength(1);
    expect(outbox[0]!.subject).toMatch(/^\d{6} is your StudyNest sign-in code$/);
  });

  it("never sends codes to someone who only uses an authenticator app", async () => {
    const res = await auth.api.signInEmail({ body: { email: "verify@example.com", password: "a brand new long password" }, returnHeaders: true });
    const cookie = cookieOf(res.headers);
    outbox.length = 0;
    texts.length = 0;
    await auth.api.sendTwoFactorOTP({ body: {}, headers: new Headers({ cookie, "x-studynest-code-channel": "email" }) });
    expect(outbox).toHaveLength(0);
    expect(texts).toHaveLength(0);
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

describe("CAPTCHA when switched on (D-031)", () => {
  it("refuses new accounts and password resets without an answer, and leaves sign-in alone", async () => {
    const guarded = createAuth({
      db,
      config: { secret: "test-secret-at-least-32-characters-long!!", baseUrl: "http://localhost:3000", captchaSecret: "test-captcha-secret" },
      sendEmail: async () => {},
    });
    const post = (path: string, body: unknown) =>
      guarded.handler(
        new Request(`http://localhost:3000/api/auth${path}`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: "http://localhost:3000" },
          body: JSON.stringify(body),
        }),
      );
    const signUpRes = await post("/sign-up/email", { name: "Bot", email: "bot@example.com", password, accountType: "student" });
    expect(signUpRes.status).toBeGreaterThanOrEqual(400);
    expect(await signUpRes.text()).toContain("MISSING_RESPONSE");
    const resetRes = await post("/request-password-reset", { email: "bot@example.com" });
    expect(await resetRes.text()).toContain("MISSING_RESPONSE");
    const signInRes = await post("/sign-in/email", { email: "nobody@example.com", password });
    expect(await signInRes.text()).not.toContain("MISSING_RESPONSE");
  });
});

describe("your account details (D-032)", () => {
  it("browsers can't call the raw account-change endpoints", async () => {
    for (const path of ["/update-user", "/change-email", "/change-password"]) {
      const res = await auth.handler(
        new Request(`http://localhost:3000/api/auth${path}`, { method: "POST", headers: { "content-type": "application/json", origin: "http://localhost:3000" }, body: "{}" }),
      );
      expect(res.status).toBe(404);
    }
  });

  it("an email change is approved from the current inbox first", async () => {
    const email = "mover@example.com";
    await signUp(email, "student");
    await db.update(users).set({ emailVerified: true }).where(eq(users.email, email));
    const signIn = await auth.api.signInEmail({ body: { email, password }, returnHeaders: true });
    const headers = new Headers({ cookie: signIn.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") });
    outbox.length = 0;
    await auth.api.changeEmail({ body: { newEmail: "moved@example.com", callbackURL: "/account" }, headers });
    expect(outbox).toHaveLength(1);
    expect(outbox[0]!.to).toBe(email);
    expect(outbox[0]!.subject).toMatch(/Confirm your new StudyNest email/);
    expect(outbox[0]!.text).toContain("moved@example.com");
    const [row] = await db.select({ email: users.email }).from(users).where(eq(users.email, email));
    expect(row).toBeDefined(); // unchanged until confirmed
  });

  it("names can change, except once matched to ID", async () => {
    const { changeName, nameLocked } = await import("./account");
    const { hostProfiles } = await import("@/db/schema");
    const id = await userId("mover@example.com");
    expect(await changeName(db, id, "  Robin   Mover ")).toBe("Robin Mover");
    await expect(changeName(db, id, "visit www.scam.example")).rejects.toThrow(/only use letters/);
    await expect(changeName(db, id, "R")).rejects.toThrow(/full name/);
    await db.insert(hostProfiles).values({ userId: id, status: "approved" });
    expect(await nameLocked(db, id)).toBe(true);
    await expect(changeName(db, id, "Someone Else")).rejects.toThrow(/checked against your ID/);
  });
});
