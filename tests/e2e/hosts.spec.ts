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
  await page.getByRole("link", { name: /Your hosting/i }).click();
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

  // Then documents that prove it (D-016): an owner shows ownership and that they live there.
  await expect(page.getByRole("heading", { name: "Documents that show you can host" })).toBeVisible();
  const ownership = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Proof you own the home" }) });
  const residence = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Proof you live there" }) });
  // A file that isn't a real PDF or image is refused.
  await ownership.getByLabel("Type of document").selectOption("council_rates_notice");
  await ownership.locator("input[type=file]").setInputFiles({ name: "rates.pdf", mimeType: "application/pdf", buffer: Buffer.from("<html>not a pdf</html>") });
  await expect(ownership.getByRole("alert")).toContainText("Upload a PDF, JPEG or PNG file.");
  await ownership.locator("input[type=file]").setInputFiles({ name: "rates.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n% rates notice\n") });
  await expect(ownership.getByText("Sent, waiting for our team")).toBeVisible();
  await residence.getByLabel("Type of document").selectOption("utility_bill");
  const png = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4e30000000049454e44ae426082", "hex");
  await residence.locator("input[type=file]").setInputFiles({ name: "bill.png", mimeType: "image/png", buffer: png });
  await expect(residence.getByText("Sent, waiting for our team")).toBeVisible();
  await page.getByRole("link", { name: "Next: Safety" }).click();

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
  await expect(page.getByRole("link", { name: /Edit/i })).toHaveCount(0);

  // --- Staff member, in a separate browser session ---
  const staffContext = await browser.newContext();
  const staff = await staffContext.newPage();
  await freshVisitor(staff);
  const staffEmail = await signUpConfirmed(staff, sql, "Sky Staff");
  await sql`insert into user_roles (user_id, role) select id, 'staff' from users where email = ${staffEmail}`;
  await sql`insert into staff_permissions (user_id, permission) select u.id, p::staff_permission from users u, unnest(enum_range(null::staff_permission)) p where u.email = ${staffEmail}`;
  await signIn(staff, staffEmail);
  await setUpAuthenticator(staff);
  await staff.goto("/admin/hosts?status=submitted");
  await staff.getByRole("link", { name: /Robin Host/i }).click();
  await expect(staff.getByText("We are a retired couple")).toBeVisible();
  await expect(staff.getByRole("button", { name: "Approve" })).toBeDisabled();

  // A person hosting in their own name must pass Stripe's photo ID check (D-067).
  // Stripe isn't reachable in tests, so record the pass the way a verified session does.
  await expect(staff.getByText("The host needs to pass the Stripe photo ID check before approving.")).toBeVisible();
  await expect(staff.getByRole("button", { name: "Record ID Check" })).toHaveCount(0);
  await sql`insert into identity_checks (user_id, method, name_matches, photo_matches, checked_at)
            select id, 'stripe_identity', true, true, now() from users where email = ${hostEmail}`;
  await staff.reload();
  await expect(staff.getByText(/verified by Stripe Identity/)).toBeVisible();

  // Still can't approve: the documents haven't been checked.
  await expect(staff.getByRole("button", { name: "Approve" })).toBeDisabled();
  await expect(staff.getByText("Accept the host's documents before approving.")).toBeVisible();
  const docLink = staff.getByRole("link", { name: /Open document \(PDF/i });
  const docUrl = await docLink.getAttribute("href");
  const doc = await staff.request.get(docUrl!);
  expect(doc.status()).toBe(200);
  expect(doc.headers()["content-type"]).toBe("application/pdf");
  expect(doc.headers()["cache-control"]).toBe("private, no-store");
  expect(doc.headers()["content-security-policy"]).toContain("object-src 'self'");
  // The host can't open their own document through the staff route.
  expect((await page.request.get(docUrl!)).status()).toBe(404);
  for (const name of ["Council rates notice", "Utility bill"]) {
    const item = staff.getByRole("listitem").filter({ hasText: name }).filter({ has: staff.getByRole("button", { name: "Accept", exact: true }) });
    await item.getByRole("button", { name: "Accept", exact: true }).click();
    await expect(staff.getByRole("status")).toContainText("Document accepted and the file deleted.");
  }
  expect((await staff.request.get(docUrl!)).status()).toBe(404);
  const proofs = await sql`select p.status, p.storage_key from property_proofs p join users u on u.id = p.host_id where u.email = ${hostEmail}`;
  expect(proofs.map((p) => [p.status, p.storage_key])).toEqual([["accepted", null], ["accepted", null]]);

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
