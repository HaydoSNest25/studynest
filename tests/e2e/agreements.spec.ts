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
  await expect(page.getByText("Signed. The room is yours.")).toBeVisible();
  await expect(page.getByText("Signed by both")).toBeVisible();
  await expect(page.getByText(/0498111222/)).toBeVisible();
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(axe.violations.map((v) => `${scheme}: ${v.id} ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  }

  await host.reload();
  await expect(host.getByText(/0411222333/)).toBeVisible();
  await hostContext.close();
});
