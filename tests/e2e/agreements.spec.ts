import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";
import { freshVisitor, signIn, signUpConfirmed, testDb } from "./helpers";

const sql = testDb();
test.afterAll(async () => sql.end());
test.beforeEach(async ({ page }) => freshVisitor(page));

test("a host makes an offer, the student signs, and contact details are shared", async ({ page, browser }) => {
  const hostContext = await browser.newContext();
  const host = await hostContext.newPage();
  await freshVisitor(host);
  const hostEmail = await signUpConfirmed(host, sql, "Morgan Lane", "a host with a room");
  const [{ id: hostId }] = await sql`select id from users where email = ${hostEmail}`;
  await sql`insert into profiles (user_id, given_name, family_name, phone) values (${hostId}, 'Morgan', 'Lane', '0498111222')
            on conflict (user_id) do update set given_name = 'Morgan', family_name = 'Lane', phone = '0498111222'`;
  await sql`insert into host_profiles (user_id, status, town, adults_in_home) values (${hostId}, 'approved', 'Wagga Wagga', 1)`;
  await sql`insert into host_background_checks (host_id, subject_name, subject_is_host, provider, status, checked_on, expires_on)
            values (${hostId}, 'Morgan Lane', true, 'manual', 'clear', '2026-01-01', '2099-01-01')`;
  await sql`insert into host_payout_accounts (user_id, stripe_account_id, charges_enabled) values (${hostId}, ${"acct_e2e" + Date.now()}, true)`;
  const title = `Quiet room ${Date.now()}`;
  const [{ id: roomId }] = await sql`insert into listings (host_id, status, accommodation_type, title, street_address, suburb, town, postcode, weekly_price_cents, bills_included, house_rules)
            values (${hostId}, 'approved', 'room_in_home', ${title}, '12 Willow Street', 'Kooringal', 'Wagga Wagga', '2650', 23000, true, 'Quiet after 10pm.') returning id`;

  const email = await signUpConfirmed(page, sql, "Riley Park");
  const [{ id: studentId }] = await sql`select id from users where email = ${email}`;
  await sql`insert into profiles (user_id, given_name, family_name, phone) values (${studentId}, 'Riley', 'Park', '0411222333')
            on conflict (user_id) do update set given_name = 'Riley', family_name = 'Park', phone = '0411222333'`;
  const [{ id: appId }] = await sql`insert into applications (listing_id, student_id, move_in_on, weeks, message, weekly_price_cents, status)
            values (${roomId}, ${studentId}, '2099-02-15', 20, 'I am a quiet nursing student and would love this room.', 23000, 'shortlisted') returning id`;

  // --- Host offers and signs ---
  await signIn(host, hostEmail);
  await expect(host).toHaveURL(/\/account$/);
  await host.goto(`/host/applications/${appId}`);
  await host.getByLabel("Type your full name to sign").fill("Morgan Lane");
  await host.getByLabel(/I have read this agreement/).check();
  await host.getByRole("button", { name: "Sign and send offer" }).click();
  await expect(host.getByText("Offer sent and signed by you.")).toBeVisible();
  await expect(host.getByText("DRAFT WORDING, FOR TESTING ONLY.")).toBeVisible();
  await expect(host.getByText("Home: 12 Willow Street, Kooringal NSW 2650")).toBeVisible();
  await expect(host.getByText("0411222333")).toHaveCount(0);

  // --- Student reads and signs ---
  await signIn(page, email);
  await expect(page).toHaveURL(/\/account$/);
  await page.goto("/student/applications");
  await page.getByRole("link", { name: "Read and sign the offer" }).click();
  await expect(page.getByText("Rent is $230.00 a week.", { exact: false })).toBeVisible();
  await page.getByLabel("Type your full name").fill("Riley Park");
  await page.getByLabel(/I have read this agreement/).check();
  await page.getByRole("button", { name: "Sign and accept the room" }).click();
  await expect(page.getByText("Signed. The room is yours once the first rent is paid.", { exact: false })).toBeVisible();
  await expect(page.getByText("Signed by both")).toBeVisible();
  await expect(page.getByText(/0498111222/)).toHaveCount(0);
  await expect(page.getByText("Phone numbers and emails are shared on", { exact: false })).toBeVisible();
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    // Park the mouse and let the new colour scheme settle, so a hover or half-applied theme isn't checked.
    await page.mouse.move(0, 0);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(axe.violations.map((v) => `${scheme}: ${v.id} ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  }

  await host.reload();
  await expect(host.getByText(/0411222333/)).toHaveCount(0);

  // --- The booking: weekly rent, paid by card (switched off without a Stripe key here) ---
  await page.getByRole("link", { name: "Go to your booking" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByText("Paid weekly in advance")).toBeVisible();
  // 20 weekly payments, shown 8 at a time (header row + 8).
  await expect(page.getByRole("link", { name: /Upcoming\s*20/i })).toBeVisible();
  await expect(page.getByRole("row")).toHaveCount(9);
  await expect(page.getByRole("link", { name: "Download (CSV)" })).toHaveAttribute("href", /payments\.csv$/);
  await page.getByRole("link", { name: "Pay $230.00" }).click();
  await expect(page.getByText("Card payments aren't switched on yet.")).toBeVisible();
  await page.getByRole("radio", { name: "An organisation pays" }).check();
  await page.getByRole("textbox", { name: /Organisation name/ }).fill("Charles Sturt University");
  await page.getByRole("button", { name: "Save who pays" }).click();
  await expect(page.getByText("Pay link for Charles Sturt University")).toBeVisible();
  await page.getByLabel("What is it about?").selectOption("condition");
  await page.getByLabel("What happened?").fill("The window in my room won't lock properly.");
  await page.getByRole("button", { name: "Send to StudyNest" }).click();
  await expect(page.getByText("Thanks for telling us.", { exact: false })).toBeVisible();
  await expect(page.getByText("The window in my room won't lock properly.")).toBeVisible();
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    // Park the mouse and let the new colour scheme settle, so a hover or half-applied theme isn't checked.
    await page.mouse.move(0, 0);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(axe.violations.map((v) => `${scheme}: ${v.id} ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  }
  const payLink = (await page.getByText(/\/pay\//).textContent())!.trim();
  const orgContext = await browser.newContext();
  const org = await orgContext.newPage();
  await org.goto(new URL(payLink).pathname);
  await expect(org.getByRole("heading", { name: "Pay rent for a student stay" })).toBeVisible();
  await expect(org.getByText("Paid by Charles Sturt University", { exact: false })).toBeVisible();
  await expect(org.getByText("12 Willow Street")).toHaveCount(0);
  await expect(org.getByText("Riley")).toHaveCount(0);
  const axe = await new AxeBuilder({ page: org }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await orgContext.close();

  await expect(page.getByText("Bank transfer to the host (your host hasn't set this up)")).toBeVisible();
  await page.goto("/account");
  await expect(page.getByText(/AC-\d{7}/)).toBeVisible();
  await page.goto("/rooms?view=map");
  await expect(page.getByRole("link", { name: "Map" })).toHaveAttribute("aria-current", "page");
  await page.goto("/student");
  await expect(page.getByText("Pay $230.00 to confirm your booking", { exact: false })).toBeVisible();
  await page.goto("/admin/problems");
  await expect(page).not.toHaveURL(/admin\/problems$/);

  await host.goto("/host/bookings");
  await expect(host.getByRole("link", { name: /Riley Park/i })).toBeVisible();
  await expect(host.getByText("Waiting for first payment")).toBeVisible();
  await hostContext.close();
});
