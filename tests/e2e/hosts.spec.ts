import { expect, test } from "./fixtures";
import { freshVisitor, setUpAuthenticator, signIn, signUpConfirmed, testDb } from "./helpers";

const sql = testDb();
test.afterAll(async () => sql.end());
test.beforeEach(async ({ page }) => freshVisitor(page));

test("a host fills in their details, staff check ID and approve them", async ({ page, browser }) => {
  // --- Host ---
  const hostEmail = await signUpConfirmed(page, sql, "Robin Host", "a host with a room");
  await signIn(page, hostEmail);
  await expect(page).toHaveURL(/\/account$/);
  await page.getByRole("link", { name: "Go to your hosting" }).click();
  await expect(page.getByText("Not sent yet")).toBeVisible();
  await expect(page.getByRole("button", { name: "Send my details for review" })).toBeDisabled();

  await page.getByRole("link", { name: "Start About you" }).click();
  await page.getByLabel("First name").fill("Robin");
  await page.getByLabel("Last name").fill("Host");
  await page.getByLabel("Mobile or phone").fill("12345");
  await page.getByLabel("Town").fill("Wagga Wagga");
  await page.getByLabel("Suburb").fill("Turvey Park");
  await page.getByLabel("Postcode").fill("2650");
  await page.getByLabel("Introduce yourself to students").fill("We are a retired couple with a quiet home near the hospital and a spare room.");
  await page.getByRole("button", { name: "Save and continue" }).click();
  // A mistake is explained and nothing typed is lost.
  await expect(page.getByText("Enter an Australian phone number")).toBeVisible();
  await expect(page.getByLabel("Suburb")).toHaveValue("Turvey Park");
  await page.getByLabel("Mobile or phone").fill("0412 345 678");
  await page.getByRole("button", { name: "Save and continue" }).click();

  // "Save and continue" goes straight to the next section.
  await expect(page.getByRole("heading", { name: "Your home and household" })).toBeVisible();
  await expect(page.getByText("Step 2 of 4")).toBeVisible();
  await page.getByLabel("Type of home").selectOption("house");
  await page.getByLabel("Adults living there (including you)").fill("2");
  await page.getByLabel("Children under 18 living there").fill("0");
  await page.getByRole("group", { name: "Does anyone smoke or vape inside the home?" }).getByLabel("No").check();
  // "Save and exit" goes back to the overview.
  await page.getByRole("button", { name: "Save and exit" }).click();
  await expect(page.getByRole("status")).toContainText("Saved: Your home");
  await expect(page.getByText("2 of 4 done")).toBeVisible();

  await page.getByRole("link", { name: "Start Permission to host" }).click();
  await page.getByLabel("I own the home").check();
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page.getByText("Please confirm you have permission to host.")).toBeVisible();
  await page.getByLabel(/I confirm I have the legal right/).check();
  await page.getByRole("button", { name: "Save and continue" }).click();

  await expect(page.getByRole("heading", { name: "Safety" })).toBeVisible();
  for (const group of [/smoke alarms/, /left quickly/, /known hazards/, /home insurer/]) {
    await page.getByRole("group", { name: group }).getByLabel("Yes").check();
  }
  await expect(page.getByRole("button", { name: "Save and exit" })).toHaveCount(0);
  await page.getByRole("button", { name: "Save and finish" }).click();
  await expect(page.getByText("4 of 4 done")).toBeVisible();
  await page.getByRole("button", { name: "Send my details for review" }).click();
  await expect(page.getByText("Your details have been sent")).toBeVisible();
  await expect(page.getByText("With our team")).toBeVisible();
  await expect(page.getByRole("link", { name: /Edit/ })).toHaveCount(0);

  // --- Staff member, in a separate browser session ---
  const staffContext = await browser.newContext();
  const staff = await staffContext.newPage();
  await freshVisitor(staff);
  const staffEmail = await signUpConfirmed(staff, sql, "Sky Staff");
  await sql`insert into user_roles (user_id, role) select id, 'staff' from users where email = ${staffEmail}`;
  await signIn(staff, staffEmail);
  await setUpAuthenticator(staff);
  await staff.goto("/admin/hosts?status=submitted");
  await staff.getByRole("link", { name: /Robin Host/ }).click();
  await expect(staff.getByText("We are a retired couple")).toBeVisible();
  await expect(staff.getByRole("button", { name: "Approve" })).toBeDisabled();

  await staff.getByLabel("ID seen").selectOption("driver_licence");
  await staff.getByLabel(/name on the ID matches/).check();
  await staff.getByLabel(/photo matches/).check();
  await staff.getByRole("button", { name: "Record ID check" }).click();
  await expect(staff.getByRole("status")).toContainText("ID check recorded.");
  await expect(staff.getByText(/Driver licence seen by Sky Staff/)).toBeVisible();

  await staff.getByRole("button", { name: "Approve" }).click();
  await expect(staff.getByRole("status")).toContainText("Decision saved.");
  const [row] = await sql`select h.status from host_profiles h join users u on u.id = h.user_id where u.email = ${hostEmail}`;
  expect(row!.status).toBe("approved");
  // Approved hosts get a payout status for staff (Stripe isn't configured in tests).
  await expect(staff.getByText("The host hasn't started payout setup.")).toBeVisible();
  await staffContext.close();

  // --- Host sees the result ---
  await page.goto("/host");
  await expect(page.getByText("You're approved to host.")).toBeVisible();
  // Payout setup stays hidden until a Stripe (test) key is set for the site.
  await expect(page.getByRole("heading", { name: "Getting paid" })).toHaveCount(0);
});

test("students can't open the hosting pages", async ({ page }) => {
  const email = await signUpConfirmed(page, sql, "Ari Student");
  await signIn(page, email);
  await expect(page).toHaveURL(/\/account$/);
  await page.goto("/host");
  await expect(page).toHaveURL(/\/account\?denied=1$/);
});
