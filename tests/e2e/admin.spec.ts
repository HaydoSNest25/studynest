import { base32 } from "@better-auth/utils/base32";
import { createOTP } from "@better-auth/utils/otp";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import postgres from "postgres";

const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
test.afterAll(async () => sql.end());
test.beforeEach(async ({ page }) => {
  const n = () => Math.floor(Math.random() * 250);
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `10.${n()}.${n()}.${n()}` });
});

const password = "a long and memorable test password";

async function signUpConfirmed(page: Page, label: string) {
  const email = `${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
  await page.goto("/sign-up");
  await page.getByLabel("Full name").fill(`${label} Tester`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("status")).toContainText("Check your inbox");
  await sql`update users set email_verified = true where email = ${email}`;
  return email;
}

async function signIn(page: Page, email: string) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

test("students can't open the admin area", async ({ page }) => {
  const email = await signUpConfirmed(page, "student");
  await signIn(page, email);
  await expect(page).toHaveURL(/\/account$/);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/account\?denied=1$/);
});

test("an admin sets up an authenticator, then works an enquiry", async ({ page }) => {
  const message = `Admin test enquiry ${Date.now()}`;
  await sql`insert into enquiries (topic, name, email, message) values ('student', 'Ari Student', 'ari@example.com', ${message})`;

  const email = await signUpConfirmed(page, "admin");
  await sql`insert into user_roles (user_id, role) select id, 'admin' from users where email = ${email}`;
  await signIn(page, email);
  await expect(page).toHaveURL(/\/account\/security\?required=1$/);
  await page.goto("/admin"); // still blocked until the authenticator is on
  await expect(page).toHaveURL(/\/account\/security\?required=1$/);

  await page.getByLabel("Your password").fill(password);
  await page.getByRole("button", { name: "Set up authenticator app" }).click();
  const key = (await page.locator("code").textContent())!.trim();
  await page.getByLabel("6-digit code").fill(await createOTP(new TextDecoder().decode(base32.decode(key))).totp());
  await page.getByRole("button", { name: "Turn on" }).click();
  await expect(page).toHaveURL(/\/account$/);

  await page.getByRole("link", { name: "Open the admin area" }).click();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Enquiries" }).click();
  await page.getByText(message).click();
  await page.getByRole("button", { name: "Mark as closed" }).click();
  await expect(page.getByRole("status")).toContainText("Status updated.");
  const [row] = await sql`select status from enquiries where message = ${message}`;
  expect(row!.status).toBe("closed");

  await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Fees and rates" }).click();
  await expect(page.getByText("Management fee in force now")).toBeVisible();
  await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Activity log" }).click();
  await expect(page.getByRole("cell", { name: "Enquiry status changed" }).first()).toBeVisible();
});
