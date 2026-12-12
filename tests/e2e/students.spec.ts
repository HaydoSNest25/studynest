import { expect, test } from "./fixtures";
import { freshVisitor, setUpAuthenticator, signIn, signUpConfirmed, testDb } from "./helpers";

const sql = testDb();
test.afterAll(async () => sql.end());
test.beforeEach(async ({ page }) => freshVisitor(page));

test("staff add a campus, and a student fills in their profile", async ({ page, browser }) => {
  // --- Staff add a campus (maps are off in tests, so it isn't placed) ---
  const staffContext = await browser.newContext();
  const staff = await staffContext.newPage();
  await freshVisitor(staff);
  const staffEmail = await signUpConfirmed(staff, sql, "Casey Staff");
  await sql`insert into user_roles (user_id, role) select id, 'staff' from users where email = ${staffEmail}`;
  await sql`insert into staff_permissions (user_id, permission) select u.id, p::staff_permission from users u, unnest(enum_range(null::staff_permission)) p where u.email = ${staffEmail}`;
  await signIn(staff, staffEmail);
  await setUpAuthenticator(staff);
  await staff.goto("/admin/campuses");
  const campus = `Test campus ${Date.now()}`;
  await staff.getByLabel("Institution").fill("Charles Sturt University");
  await staff.getByLabel("Campus name").fill(campus);
  await staff.getByLabel("Town").fill("Wagga Wagga");
  await staff.getByLabel("Street address").fill("Boorooma Street");
  await staff.getByRole("button", { name: "Add campus" }).click();
  await expect(staff.getByRole("status")).toContainText("Campus added.");
  await expect(staff.getByRole("row", { name: new RegExp(campus) }).getByText("Not placed")).toBeVisible();
  await staffContext.close();

  // --- Student ---
  const email = await signUpConfirmed(page, sql, "Ari Student");
  await signIn(page, email);
  await page.getByRole("link", { name: /Your student profile/i }).click();
  await expect(page.getByText("0 of 5 done")).toBeVisible();

  await page.getByRole("link", { name: "Start About you" }).click();
  await page.getByLabel("First name").fill("Ari");
  await page.getByLabel("Last name").fill("Student");
  await page.getByLabel("Mobile", { exact: true }).fill("0412 345 678");
  await page.getByLabel("Introduce yourself to hosts").fill("First-year nursing student from Griffith. Tidy, quiet and I love cooking.");
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page.getByText("StudyNest is for students aged 18 or over for now.")).toBeVisible();
  await expect(page.getByLabel("First name")).toHaveValue("Ari");
  await page.getByLabel("I'm 18 or over.").check();
  await page.getByRole("button", { name: "Save and continue" }).click();

  await expect(page.getByRole("heading", { name: "Your study" })).toBeVisible();
  await page.getByLabel("University").check();
  await page.getByLabel("Campus", { exact: true }).selectOption({ label: `Charles Sturt University, ${campus} (Wagga Wagga)` });
  await page.getByLabel("Course or placement").fill("Bachelor of Nursing");
  await page.getByLabel("Starts").fill("2027-02-22");
  await page.getByRole("button", { name: "Save and continue" }).click();

  await expect(page.getByRole("heading", { name: "What you're looking for" })).toBeVisible();
  await expect(page.getByLabel("Town you want to live in")).toHaveValue("Wagga Wagga");
  await page.getByLabel("Most you can pay a week ($)").fill("260");
  await page.getByLabel("Move in from").fill("2027-02-15");
  await page.getByLabel("How many weeks").fill("40");
  await page.getByLabel("A room in a host's home").check();
  for (const [q, a] of [[/parking/, "No"], [/own bathroom/, "No"], [/furnished/, "Yes"]] as const) {
    await page.getByRole("group", { name: q }).getByLabel(a).check();
  }
  await page.getByRole("button", { name: "Save and exit" }).click();
  await expect(page.getByRole("status")).toContainText("Saved: What You're Looking For");
  await expect(page.getByText("3 of 5 done")).toBeVisible();
  await expect(page.getByText("Up to $260.00 a week")).toBeVisible();

  await page.getByRole("link", { name: "Start How you live" }).click();
  await page.getByRole("group", { name: "Do you smoke or vape?" }).getByLabel("No").check();
  await page.getByLabel("Early to bed, early to rise").check();
  await page.getByLabel("A quiet home").check();
  await page.getByLabel("Step-free entry (no stairs to get in)").check();
  await page.getByRole("button", { name: "Save and continue" }).click();
  await page.getByLabel("Their name").fill("Sam Student");
  await page.getByLabel("Their phone").fill("0498 765 432");
  await page.getByLabel("Who they are to you").fill("Mum");
  await page.getByRole("button", { name: "Save and finish" }).click();
  await expect(page.getByText("5 of 5 done")).toBeVisible();
  await expect(page.getByText("Your profile is complete.")).toBeVisible();
});

test("hosts can't open the student pages", async ({ page }) => {
  const email = await signUpConfirmed(page, sql, "Hal Host", "a host with a room");
  await signIn(page, email);
  await expect(page).toHaveURL(/\/account$/);
  await page.goto("/student");
  await expect(page).toHaveURL(/\/account\?denied=1$/);
});

test("a student verifies with a document, staff check it and the file is deleted", async ({ page, browser }) => {
  const email = await signUpConfirmed(page, sql, "Vic Student");
  await signIn(page, email);
  await expect(page).toHaveURL(/\/account$/);
  await page.goto("/student");
  await page.getByRole("link", { name: "Verify now" }).click();
  await expect(page.getByRole("heading", { name: "Show you're a student" })).toBeVisible();

  // A personal email isn't a student email.
  await page.getByLabel("Student email").fill("vic@gmail.com");
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByText("Use your university or TAFE email")).toBeVisible();

  await page.getByLabel("Type of document").selectOption("confirmation_of_enrolment");
  await page.locator("input[type=file]").setInputFiles({ name: "coe.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n% CoE\n") });
  await expect(page.getByRole("list", { name: "Documents waiting for our team" })).toContainText("Confirmation of Enrolment (CoE)");

  const staffContext = await browser.newContext();
  const staff = await staffContext.newPage();
  await freshVisitor(staff);
  const staffEmail = await signUpConfirmed(staff, sql, "Kit Staff");
  await sql`insert into user_roles (user_id, role) select id, 'staff' from users where email = ${staffEmail}`;
  await sql`insert into staff_permissions (user_id, permission) select u.id, p::staff_permission from users u, unnest(enum_range(null::staff_permission)) p where u.email = ${staffEmail}`;
  await signIn(staff, staffEmail);
  await setUpAuthenticator(staff);
  await staff.goto("/admin/students");
  const item = staff.getByRole("listitem").filter({ hasText: "Vic Student" });
  await expect(item.getByRole("link", { name: /Open document/i })).toBeVisible();
  await item.getByRole("button", { name: "Verify student" }).click();
  await expect(staff.getByRole("status")).toContainText("Student verified and the file deleted.");
  await expect(staff.getByRole("row", { name: /Vic Student/ }).first()).toContainText("Verified");
  await staffContext.close();

  await page.goto("/student");
  await expect(page.getByText(/Student verified until/)).toBeVisible();
  const [row] = await sql`select storage_key, file_deleted_at from student_verifications v join users u on u.id = v.user_id where u.email = ${email}`;
  expect(row!.storage_key).toBeNull();
  expect(row!.file_deleted_at).not.toBeNull();
});
