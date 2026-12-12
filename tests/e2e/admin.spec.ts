import { base32 } from "@better-auth/utils/base32";
import { createOTP } from "@better-auth/utils/otp";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import postgres from "postgres";
import AxeBuilder from "@axe-core/playwright";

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

  await page.getByRole("region", { name: "Authenticator app (safest)" }).getByLabel("Your password").fill(password);
  await page.getByRole("button", { name: "Set up authenticator app" }).click();
  const key = (await page.locator("code").textContent())!.trim();
  await page.getByLabel("6-digit code").fill(await createOTP(new TextDecoder().decode(base32.decode(key))).totp());
  await page.getByRole("button", { name: "Turn On", exact: true }).click();
  await expect(page).toHaveURL(/\/account$/);

  await page.getByRole("link", { name: /Admin area/i }).click();
  await expect(page.getByRole("heading", { name: /^Good (morning|afternoon|evening)/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Needs attention" })).toBeVisible();
  await expect(page.getByRole("figure").filter({ hasText: "New accounts" })).toBeVisible();
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" }); // no fades mid-check
    // Park the mouse and let the new colour scheme settle, so a hover or half-applied theme isn't checked.
    await page.mouse.move(0, 0);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(axe.violations.map((v) => `${scheme}: ${v.id} ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  }

  // Supply and demand: filters, tables and exports, accessible in both modes.
  await page.goto("/admin/supply?state=NSW");
  await expect(page.getByRole("heading", { name: "New South Wales" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Towns/ })).toBeVisible();
  const csv = await page.request.get("/admin/supply/export?view=towns");
  expect(csv.status()).toBe(200);
  expect(await csv.text()).toContain("Students looking");
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    // Park the mouse and let the new colour scheme settle, so a hover or half-applied theme isn't checked.
    await page.mouse.move(0, 0);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const axe = await new AxeBuilder({ page }).exclude("iframe").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(axe.violations.map((v) => `supply ${scheme}: ${v.id} ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  }
  await page.goto("/admin");
  await page.emulateMedia({ colorScheme: "light" });

  // Quick search: suggestions as you type, then straight to the record.
  const search = page.getByRole("combobox", { name: /Search accounts/ });
  await page.keyboard.press("/");
  await expect(search).toBeFocused();
  await search.fill("admin Tester");
  await expect(page.getByRole("option").first()).toContainText("admin Tester");
  await search.press("Enter");
  await expect(page).toHaveURL(/\/admin\/search\?q=admin\+Tester/);
  await expect(page.getByRole("status").filter({ hasText: "for “admin Tester”" })).toBeVisible();
  await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Enquiries" }).click();
  await page.getByText(message).click();
  await page.getByRole("button", { name: "Mark as closed" }).click();
  await expect(page.getByRole("status")).toContainText("Status updated.");
  const [row] = await sql`select status from enquiries where message = ${message}`;
  expect(row!.status).toBe("closed");

  // Assign the enquiry as a task, find it under My tasks, and finish it.
  const taskTitle = `Follow up ${Date.now()}`;
  await page.getByLabel("What needs doing").fill(taskTitle);
  await page.getByRole("button", { name: "Assign task" }).click();
  await expect(page.getByRole("status")).toContainText("Task assigned.");
  await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: /My tasks/i }).click();
  const task = page.getByRole("listitem").filter({ hasText: taskTitle });
  await expect(task.getByRole("link", { name: "Open enquiry" })).toBeVisible();
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    // Park the mouse and let the new colour scheme settle, so a hover or half-applied theme isn't checked.
    await page.mouse.move(0, 0);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(axe.violations.map((v) => `tasks ${scheme}: ${v.id} ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  }
  await page.emulateMedia({ colorScheme: "light" });
  await task.getByRole("button", { name: "Mark done" }).click();
  await expect(page.getByRole("status")).toContainText("Task done.");

  // De-identified security export.
  const sec = await page.request.get("/admin/security/export?days=7");
  expect(sec.status()).toBe(200);
  expect(await sec.text()).toContain("Address (pseudonym)");

  await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Fees and rates" }).click();
  await expect(page.getByRole("link", { name: /^Service fee/i })).toContainText("13%");
  await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Activity log" }).click();
  await expect(page.getByRole("cell", { name: "Enquiry status changed" }).first()).toBeVisible();
});
