import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";
import { freshVisitor, setUpAuthenticator, signIn, signUpConfirmed, testDb } from "./helpers";

const sql = testDb();
// The room search ad space is shared state: start and finish with it off.
const spaceOff = () => sql`update ad_slots set enabled = false where slot = 'search'`;
test.beforeAll(spaceOff);
test.afterAll(async () => {
  await spaceOff();
  await sql.end();
});

async function axe(page: import("@playwright/test").Page) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    // Park the mouse and let the new colour scheme settle, so a hover or half-applied theme isn't checked.
    await page.mouse.move(0, 0);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(r.violations.map((v) => `${scheme}: ${v.id} ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  }
}

test("staff run an ad in a space they switch on, and add a partner to Student deals", async ({ page, browser }) => {
  const tag = Array.from({ length: 6 }, () => "abcdefghjkmnpqrstuvwxyz"[Math.floor(Math.random() * 23)]).join(""); // letters only: long numbers look like phone numbers to the screener
  const advertiser = `Campus Bikes ${tag}`;
  const partner = `Move Mates ${tag}`;
  await freshVisitor(page);
  const email = await signUpConfirmed(page, sql, "Morgan Marketing");
  await sql`insert into user_roles (user_id, role) select id, 'staff' from users where email = ${email}`;
  await sql`insert into staff_permissions (user_id, permission) select id, 'marketing' from users where email = ${email}`;
  await signIn(page, email);
  await setUpAuthenticator(page);

  await page.goto("/admin/marketing/ads/new");
  await page.getByLabel("Advertiser").fill(advertiser);
  await page.getByLabel("Ad space").selectOption("search");
  await page.getByLabel("Headline").fill("10% off a commuter bike");
  await page.getByLabel("Offer").fill("Show your student card in store for 10% off any commuter bike.");
  await page.getByLabel("Link (https://)").fill("https://example.com/bikes");
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(new Date());
  await page.getByLabel("Starts").fill(today);
  await page.getByLabel("Ends").fill(today);
  await page.getByLabel(/Agreed price/).fill("150");
  await page.getByRole("button", { name: "Save as draft" }).click();
  await expect(page.getByRole("status")).toContainText("saved as a draft");
  await expect(page.getByLabel(`Advertisement from ${advertiser}`)).toBeVisible(); // preview
  await page.getByRole("button", { name: "Make live" }).click();
  await expect(page.getByRole("status")).toContainText("Ad is live");
  await expect(page.getByText("this ad space is switched off")).toBeVisible();

  await page.goto("/admin/marketing");
  await expect(page.getByRole("row", { name: new RegExp(advertiser) })).toContainText("$150.00");
  await axe(page);

  // Make sure only this test's ad is live in the search space, then switch it on.
  await sql`update ad_campaigns set status = 'ended' where slot = 'search' and status = 'live' and advertiser <> ${advertiser}`;
  await page.getByRole("button", { name: "Switch On Room Search" }).click();
  await expect(page.getByRole("status")).toContainText("Ad space switched on");

  const ctx = await browser.newContext();
  const visitor = await ctx.newPage();
  await freshVisitor(visitor);
  await visitor.goto("/rooms");
  const adBox = visitor.getByLabel(`Advertisement from ${advertiser}`);
  // The space shows after the results, so only check when there are rooms to show.
  if (await visitor.getByRole("heading", { name: "Nothing fits those filters right now." }).count() === 0) {
    await expect(adBox).toContainText("Ad");
    await adBox.scrollIntoViewIfNeeded(); // views count once the ad is on screen for a second
    await expect(adBox.getByRole("link", { name: /See the offer/i })).toHaveAttribute("rel", "sponsored noopener");
    await expect.poll(async () => (await sql`select coalesce(sum(views), 0)::int as n from ad_daily_stats d join ad_campaigns c on c.id = d.campaign_id where c.advertiser = ${advertiser}`)[0]!.n).toBeGreaterThan(0);
  }
  const [{ id }] = await sql`select id from ad_campaigns where advertiser = ${advertiser}`;
  const click = await visitor.request.get(`/go/ad/${id}`, { maxRedirects: 0 });
  expect(click.status()).toBe(302);
  expect(click.headers().location).toBe("https://example.com/bikes");

  // Partner link.
  await page.goto("/admin/marketing/partners/new");
  await page.getByLabel("Partner name").fill(partner);
  await page.getByLabel("Category").selectOption("moving");
  await page.getByLabel("What students get").fill("Student rates on small moves and free boxes.");
  await page.getByLabel(/Affiliate link/).fill("https://example.com/move?ref=sn");
  await page.getByLabel(/Deal notes/).fill("8% commission, contact Alex");
  await page.getByRole("button", { name: "Save as proposed" }).click();
  await expect(page.getByRole("status")).toContainText("saved as proposed");
  await page.getByRole("button", { name: "Make active" }).click();
  await expect(page.getByRole("status")).toContainText("Partner is active");

  await visitor.goto("/deals");
  await expect(visitor.getByText("StudyNest may be paid")).toBeVisible();
  await expect(visitor.getByText(partner, { exact: true })).toBeVisible();
  await expect(visitor.getByText("8% commission")).toHaveCount(0);
  await axe(visitor);
  const go = await visitor.request.get(await visitor.getByRole("link", { name: new RegExp(`Go to ${partner}`) }).getAttribute("href") as string, { maxRedirects: 0 });
  expect(go.headers().location).toBe("https://example.com/move?ref=sn");
  await ctx.close();

  // Tidy up shared state so other tests see the default (spaces off).
  await sql`update ad_campaigns set status = 'ended' where advertiser = ${advertiser}`;
  await sql`update partner_links set status = 'paused' where partner = ${partner}`;
});

test("ads and partner pages are team-only", async ({ page }) => {
  await freshVisitor(page);
  const email = await signUpConfirmed(page, sql, "Sky Student");
  await signIn(page, email);
  await expect(page).not.toHaveURL(/sign-in/);
  // Let the sign-in redirect finish, or it aborts the next page load.
  await page.waitForLoadState("networkidle");
  await page.goto("/admin/marketing");
  await expect(page).toHaveURL(/\/account\?denied=1$/);
});
