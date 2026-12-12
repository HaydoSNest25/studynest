import { expect, test } from "./fixtures";
import { freshVisitor, setUpAuthenticator, signIn, signUpConfirmed, testDb } from "./helpers";

const sql = testDb();
test.afterAll(async () => sql.end());
test.beforeEach(async ({ page }) => freshVisitor(page));

test("a student applies, staff check their income, and the host sees only badges", async ({ page, browser }) => {
  test.setTimeout(90_000);
  // --- A live room ---
  const hostContext = await browser.newContext();
  const host = await hostContext.newPage();
  await freshVisitor(host);
  const hostEmail = await signUpConfirmed(host, sql, "Harper Host", "a host with a room");
  const [{ id: hostId }] = await sql`select id from users where email = ${hostEmail}`;
  await sql`insert into host_profiles (user_id, status, town, adults_in_home) values (${hostId}, 'approved', 'Wagga Wagga', 1)`;
  await sql`insert into host_background_checks (host_id, subject_name, subject_is_host, provider, status, checked_on, expires_on)
            values (${hostId}, 'Harper Host', true, 'manual', 'clear', '2026-01-01', '2099-01-01')`;
  const title = `Garden room ${Date.now()}`;
  const [{ id: roomId }] = await sql`insert into listings (host_id, status, accommodation_type, title, suburb, town, weekly_price_cents, bills_included, min_weeks)
            values (${hostId}, 'approved', 'room_in_home', ${title}, 'Kooringal', 'Wagga Wagga', 22000, true, 4) returning id`;

  // --- A student with a complete profile who isn't verified yet ---
  const email = await signUpConfirmed(page, sql, "Jordan Student");
  const [{ id: studentId }] = await sql`select id from users where email = ${email}`;
  await sql`insert into profiles (user_id, given_name, family_name, phone) values (${studentId}, 'Jordan', 'Student', '0412345678')
            on conflict (user_id) do update set given_name = 'Jordan', phone = '0412345678'`;
  await sql`insert into student_profiles (user_id, about, adult_confirmed_at, study_type, institution, course, study_starts_on, preferred_town,
              budget_max_cents, move_in_from, stay_weeks, accommodation_types, needs_parking, needs_private_bathroom, needs_furnished,
              smokes, rhythm, vibe, emergency_name, emergency_phone, emergency_relationship)
            values (${studentId}, 'Second-year teaching student. Quiet, tidy and friendly.', now(), 'university', 'CSU', 'Bachelor of Education',
              '2027-02-22', 'Wagga Wagga', 25000, '2027-02-15', 30, '{room_in_home}', false, false, true, false, 'early', 'quiet',
              'Alex', '0400000000', 'Parent')`;
  await signIn(page, email);
  await expect(page).toHaveURL(/\/account$/);

  await page.goto(`/rooms/${roomId}`);
  await expect(page.getByRole("link", { name: "Show you're a student" })).toBeVisible();
  await sql`insert into student_verifications (user_id, method, institution_email, status, verified_at, expires_at)
            values (${studentId}, 'institution_email', ${`j${Date.now()}@csu.edu.au`}, 'verified', now(), now() + interval '1 year')`;
  await page.reload();
  await page.getByLabel("Weeks").fill("30");
  await page.getByLabel("Note to the host").fill("Hi Harper, I start placement in February and would love the garden room.");
  await page.getByRole("button", { name: "Send application" }).click();
  await expect(page).toHaveURL(/\/student\/applications\?sent=1$/);
  await expect(page.getByText("Sent to the host")).toBeVisible();

  // --- The host sees the application, with "Income not checked yet" ---
  await signIn(host, hostEmail);
  await expect(host).toHaveURL(/\/account$/);
  await host.goto("/host/applications");
  await host.getByRole("link", { name: new RegExp(`Jordan · ${title}`) }).click();
  await expect(host.getByText("Student verified", { exact: true })).toBeVisible();
  await expect(host.getByText("Income not checked yet")).toBeVisible();
  await expect(host.getByText("Bachelor of Education", { exact: false })).toBeVisible();
  await expect(host.getByText("0412345678")).toHaveCount(0);
  await host.getByRole("button", { name: "Shortlist" }).click();
  await expect(host.getByRole("status")).toContainText("Shortlisted");

  // --- The student uploads proof of income ---
  await page.goto("/student/income");
  await page.getByLabel("Type of document").selectOption("payslip");
  await page.locator("input[type=file]").setInputFiles({ name: "payslip.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n% payslip\n") });
  await expect(page.getByRole("list", { name: "Documents waiting for our team" })).toContainText("Recent payslips");

  // --- Staff use the calculator; saving deletes the document ---
  const staffContext = await browser.newContext();
  const staff = await staffContext.newPage();
  await freshVisitor(staff);
  const staffEmail = await signUpConfirmed(staff, sql, "Robin Staff");
  await sql`insert into user_roles (user_id, role) select id, 'staff' from users where email = ${staffEmail}`;
  await sql`insert into staff_permissions (user_id, permission) select u.id, p::staff_permission from users u, unnest(enum_range(null::staff_permission)) p where u.email = ${staffEmail}`;
  await signIn(staff, staffEmail);
  await setUpAuthenticator(staff);
  await staff.goto("/admin/students");
  await staff.getByRole("link", { name: "Jordan Student" }).first().click();
  await expect(staff.getByRole("link", { name: /Open document/i })).toBeVisible();
  await staff.getByLabel("Source 1").selectOption("wages");
  await staff.getByLabel("Amount ($)").fill("900");
  await staff.getByLabel("How often").selectOption("fortnightly");
  await expect(staff.getByText("$225.00 a week")).toBeVisible(); // 50% of $450
  await expect(staff.getByRole("status")).toContainText("Host would see: Rent covered");
  await staff.getByRole("button", { name: "Save check and delete documents" }).click();
  await expect(staff.getByText("Check saved and 1 document deleted.")).toBeVisible();
  await expect(staff.getByText("Wages (job): $900.00 a fortnight = $450.00 a week")).toBeVisible();
  await staffContext.close();
  const [doc] = await sql`select storage_key from income_documents where student_id = ${studentId}`;
  expect(doc!.storage_key).toBeNull();

  // --- The host now sees "Rent covered", never the amount ---
  await host.reload();
  await expect(host.getByText("Rent covered", { exact: true })).toBeVisible();
  await expect(host.getByText("$450")).toHaveCount(0);
  await hostContext.close();
});
