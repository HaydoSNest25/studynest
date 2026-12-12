import { base32 } from "@better-auth/utils/base32";
import { createOTP } from "@better-auth/utils/otp";
import type { Page } from "@playwright/test";
import postgres from "postgres";
import { expect } from "./fixtures";

export const password = "a long and memorable test password";
export const uniqueEmail = (label: string) => `${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;

export function testDb() {
  return postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
}

// Each test looks like a different visitor, so login rate limits don't collide.
export async function freshVisitor(page: Page) {
  const n = () => Math.floor(Math.random() * 250);
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `10.${n()}.${n()}.${n()}` });
}

export async function signUpConfirmed(
  page: Page,
  sql: postgres.Sql,
  name: string,
  type: "a student" | "a host with a room" = "a student",
) {
  const email = uniqueEmail(name.split(" ")[0]!.toLowerCase());
  await page.goto("/sign-up");
  await page.getByRole("radio", { name: type === "a student" ? /^Student/ : /^Host/ }).check();
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("status")).toContainText("Check your inbox");
  await sql`update users set email_verified = true where email = ${email}`;
  return email;
}

export async function signIn(page: Page, email: string) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

// Staff and admin must turn on an authenticator app; they land on this page first.
export async function setUpAuthenticator(page: Page) {
  await expect(page).toHaveURL(/\/account\/security\?required=1$/);
  await page.getByRole("region", { name: "Authenticator app (safest)" }).getByLabel("Your password").fill(password);
  await page.getByRole("button", { name: "Set up authenticator app" }).click();
  const key = (await page.locator("code").textContent())!.trim();
  await page.getByLabel("6-digit code").fill(await createOTP(new TextDecoder().decode(base32.decode(key))).totp());
  await page.getByRole("button", { name: "Turn On", exact: true }).click();
  await expect(page).toHaveURL(/\/account$/);
}
