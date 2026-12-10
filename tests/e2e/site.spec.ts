import { expect, test } from "@playwright/test";
import postgres from "postgres";

const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
test.afterAll(async () => sql.end());

test("every page in the menu opens", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  for (const name of ["Become a host", "For students", "How it works", "FAQ", "Contact"]) {
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name }).click();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
});

test("mobile menu works", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByText("Menu").click();
  await page.getByRole("navigation", { name: "Mobile" }).getByRole("link", { name: "FAQ" }).click();
  await expect(page).toHaveURL(/\/faq$/);
});

test("calculator uses the stored fee and matches the briefing example", async ({ page }) => {
  await page.goto("/hosts");
  const calc = page.locator("#calculator");
  await expect(calc.getByText("StudyNest fee (13%, incl. GST)")).toBeVisible();
  // Defaults: 1 room, $250 a week, 48 weeks.
  await expect(calc.getByRole("row", { name: /Rent paid by students/ })).toContainText("$12,000.00");
  await expect(calc.getByRole("row", { name: /StudyNest fee/ })).toContainText("$1,560.00");
  await expect(calc.getByRole("row", { name: /^Paid to you/ })).toContainText("$10,440.00");

  await calc.getByLabel("Rooms available").fill("2");
  await expect(calc.getByRole("row", { name: /^Paid to you/ })).toContainText("$20,880.00");
  await expect(calc.getByText("This is an estimate, not a promise of income.")).toBeVisible();
});

test("contact form explains mistakes, then saves the enquiry", async ({ page }) => {
  const email = `contact-${Date.now()}@example.com`;
  await page.goto("/contact");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText("Please choose what your enquiry is about.")).toBeVisible();

  await page.getByLabel("What's it about?").selectOption("hosting");
  await page.getByLabel("Your name").fill("Robin Host");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Town (optional)").fill("Bathurst");
  await page.getByLabel("Message").fill("I have a granny flat near the campus. Could it work?");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByRole("status")).toContainText("your message has been sent");

  const rows = await sql`select topic, town from enquiries where email = ${email}`;
  expect(rows).toEqual([{ topic: "hosting", town: "Bathurst" }]);
});
