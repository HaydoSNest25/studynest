import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { freshVisitor, signIn, signUpConfirmed, testDb } from "./helpers";

// Every host-facing page must pass automated WCAG 2.2 AA checks (axe), in both
// light and dark mode. Automated checks catch roughly a third of real issues, so
// keyboard and screen-reader behaviour is also covered in the feature tests.
const sql = testDb();
test.afterAll(async () => sql.end());
test.beforeEach(async ({ page }) => freshVisitor(page));

async function audit(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  if (process.env.A11Y_SHOTS) {
    const scheme = await page.evaluate(() => (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
    await page.screenshot({ path: `${process.env.A11Y_SHOTS}/${scheme}${path.replace(/[^a-z0-9]+/gi, "_")}.png`, fullPage: true });
  }
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  return results.violations.map((v) => ({
    path,
    id: v.id,
    impact: v.impact,
    help: v.help,
    nodes: v.nodes.slice(0, 3).map((n) => `${n.target.join(" ")} :: ${n.failureSummary?.split("\n")[1]?.trim() ?? ""}`),
  }));
}

for (const scheme of ["light", "dark"] as const) {
  test(`public and host pages pass automated accessibility checks (${scheme})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme: scheme });

    const found = [];
    for (const path of ["/", "/hosts", "/students", "/how-it-works", "/faq", "/contact", "/sign-in", "/sign-up"]) {
      found.push(...(await audit(page, path)));
    }

    // A host still filling in their details.
    const draftEmail = await signUpConfirmed(page, sql, "Dana Draft", "a host with a room");
    await signIn(page, draftEmail);
    await expect(page).toHaveURL(/\/account$/);
    for (const path of ["/account", "/account/security", "/host", "/host/about", "/host/home", "/host/permission", "/host/safety", "/host/messages"]) {
      found.push(...(await audit(page, path)));
    }

    // An approved host with a draft room and a payments page.
    await page.context().clearCookies();
    const hostEmail = await signUpConfirmed(page, sql, "Avery Approved", "a host with a room");
    await sql`insert into host_profiles (user_id, status, town, suburb, postcode)
              select id, 'approved', 'Wagga Wagga', 'Kooringal', '2650' from users where email = ${hostEmail}`;
    await signIn(page, hostEmail);
    await expect(page).toHaveURL(/\/account$/);
    await page.goto("/host");
    await page.getByRole("button", { name: "Add a room" }).click();
    await expect(page.getByRole("heading", { name: "New listing" })).toBeVisible();
    const listingPath = new URL(page.url()).pathname;
    for (const path of ["/host", listingPath, "/host/payments", "/host/payments/statement"]) {
      found.push(...(await audit(page, path)));
    }

    if (found.length) console.log(JSON.stringify(found, null, 2));
    expect(found).toEqual([]);
  });
}
