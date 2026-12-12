import { base32 } from "@better-auth/utils/base32";
import { createOTP } from "@better-auth/utils/otp";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import postgres from "postgres";

// Full login journey against a real database. Emails aren't readable here, so the
// test confirms the address directly in the database (the email link itself is
// covered by the database tests).
const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
test.afterAll(async () => sql.end());

// Sign-in attempts are rate limited per visitor address. Give each test its own
// address so reruns don't trip the limit (the limit itself is tested separately).
test.beforeEach(async ({ page }) => {
  const ip = `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
  await page.setExtraHTTPHeaders({ "x-forwarded-for": ip });
});

const password = "a long and memorable test password";
const uniqueEmail = (label: string) => `${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;

async function signUp(page: Page, email: string, type: "a student" | "a host with a room") {
  await page.goto("/sign-up");
  await page.getByRole("radio", { name: type === "a student" ? /^Student/ : /^Host/ }).check();
  await page.getByLabel("Full name").fill("Casey Tester");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("status")).toContainText("Check your inbox");
}

async function signIn(page: Page, email: string) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

const confirmEmail = (email: string) => sql`update users set email_verified = true where lower(email) = lower(${email})`;

async function codeFor(key: string) {
  return createOTP(new TextDecoder().decode(base32.decode(key))).totp();
}

test("signed-out visitors are sent to sign in", async ({ page }) => {
  await page.goto("/account");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("host signs up, confirms email, turns on an authenticator app and signs in with it", async ({ page }) => {
  const email = uniqueEmail("host");
  await signUp(page, email, "a host with a room");

  await signIn(page, email);
  await expect(page.getByRole("alert").filter({ hasText: /./ })).toContainText("confirm your email");

  await confirmEmail(email);
  await signIn(page, email);
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByText("Host", { exact: true })).toBeVisible();

  await page.getByRole("link", { name: "Set up" }).click();
  await page.getByRole("region", { name: "Authenticator app (safest)" }).getByLabel("Your password").fill(password);
  await page.getByRole("button", { name: "Set up authenticator app" }).click();
  const key = (await page.locator("code").textContent())!.trim();
  await page.getByLabel("6-digit code").fill(await codeFor(key));
  await page.getByRole("button", { name: "Turn On", exact: true }).click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByText("A code from your authenticator app, a text or an email is needed to sign in.")).toBeVisible();

  await page.getByRole("button", { name: "Sign Out", exact: true }).click();
  await expect(page).toHaveURL(/\/sign-in$/);

  await signIn(page, email);
  await expect(page).toHaveURL(/\/sign-in\/two-factor$/);
  await page.getByLabel("6-digit code").fill(await codeFor(key));
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/account$/);
});

test("a student turns on email codes and is asked for one at sign-in (D-030)", async ({ page }) => {
  const email = uniqueEmail("student-codes");
  await signUp(page, email, "a student");
  await confirmEmail(email);
  await signIn(page, email);
  await expect(page).toHaveURL(/\/account$/);

  await page.goto("/account/security");
  const panel = page.getByRole("region", { name: "Email codes" });
  await panel.getByLabel("Your password").fill(password);
  await panel.getByRole("button", { name: "Turn on email codes" }).click();
  await expect(panel.getByRole("button", { name: "Turn off email codes" })).toBeVisible();

  await page.goto("/account");
  await page.getByRole("button", { name: "Sign Out", exact: true }).click();
  await signIn(page, email);
  await expect(page).toHaveURL(/\/sign-in\/two-factor$/);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByText(/We emailed a code to/)).toBeVisible();
  // The code itself is checked in the database tests; emails aren't readable here.
  await expect(page.getByLabel("6-digit code")).toBeVisible();
});

test("a person changes their name and password from their account (D-032)", async ({ page }) => {
  const email = uniqueEmail("changer");
  await signUp(page, email, "a student");
  await confirmEmail(email);
  await signIn(page, email);
  await expect(page).toHaveURL(/\/account$/);

  const details = page.getByRole("region", { name: "Your details" });
  await details.getByText("Name", { exact: true }).click();
  await details.getByLabel("Full name").fill("Casey Changed");
  await details.getByRole("button", { name: "Save name" }).click();
  await expect(details.getByText("Name saved.")).toBeVisible();

  await details.getByText("Password", { exact: true }).click();
  await details.getByLabel("Current password").fill(password);
  await details.locator("input[name=newPassword]").fill("an even longer brand new password");
  await details.getByLabel("New password again").fill("an even longer brand new password");
  await details.getByRole("button", { name: "Change password" }).click();
  await expect(details.getByText(/Password changed/)).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "G'day, Casey" })).toBeVisible();
  await page.getByRole("button", { name: "Sign Out", exact: true }).click();
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("an even longer brand new password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/account$/);
});

test("a person asks to delete their account and can cancel (D-034)", async ({ page }) => {
  const email = uniqueEmail("leaver");
  await signUp(page, email, "a student");
  await confirmEmail(email);
  await signIn(page, email);
  await expect(page).toHaveURL(/\/account$/);

  const panel = page.getByRole("region", { name: "Delete your account" });
  await panel.getByText("Delete my account…").click();
  await panel.getByLabel("Your password").fill(password);
  await panel.getByLabel(/I understand my account/).check();
  await panel.getByRole("button", { name: "Ask to delete my account" }).click();
  await expect(panel.getByText(/You asked for your account to be deleted/)).toBeVisible();
  await panel.getByRole("button", { name: "Cancel and keep my account" }).click();
  await expect(panel.getByText("Delete my account…")).toBeVisible();
});

test("staff without an authenticator app must set one up first", async ({ page }) => {
  const email = uniqueEmail("staff");
  await signUp(page, email, "a student");
  await confirmEmail(email);
  await sql`insert into user_roles (user_id, role) select id, 'staff' from users where lower(email) = lower(${email})`;
  await signIn(page, email);
  await expect(page).toHaveURL(/\/account\/security\?required=1$/);
  await expect(page.getByRole("alert").filter({ hasText: /./ })).toContainText("must use an authenticator app");
});

test("repeated wrong passwords are slowed down", async ({ page }) => {
  const email = uniqueEmail("nobody");
  await page.goto("/sign-in");
  const alert = page.getByRole("alert").filter({ hasText: /./ });
  for (let attempt = 0; attempt < 6; attempt++) {
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("not the right password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(alert).toBeVisible();
    if ((await alert.textContent())?.includes("Too many attempts")) {
      // The security monitor saw it (D-048).
      const [{ failed, limited }] = await sql`select count(*) filter (where type = 'sign_in_failed')::int as failed, count(*) filter (where type = 'rate_limited')::int as limited from security_events where occurred_at > now() - interval '5 minutes'`;
      expect(failed).toBeGreaterThan(0);
      expect(limited).toBeGreaterThan(0);
      return;
    }
  }
  throw new Error("expected the sixth attempt to be refused");
});
