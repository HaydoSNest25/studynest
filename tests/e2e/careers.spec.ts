import { expect, test } from "./fixtures";
import { freshVisitor, setUpAuthenticator, signIn, signUpConfirmed, testDb } from "./helpers";

const sql = testDb();
test.afterAll(async () => sql.end());

test("staff post a job, a visitor applies with a CV, and staff decide it", async ({ page, browser }) => {
  const title = `Host partnerships coordinator ${Date.now()}`;
  await freshVisitor(page);
  const staffEmail = await signUpConfirmed(page, sql, "Casey Staff");
  await sql`insert into user_roles (user_id, role) select id, 'staff' from users where email = ${staffEmail}`;
  await sql`insert into staff_permissions (user_id, permission) select id, 'careers' from users where email = ${staffEmail}`;
  await signIn(page, staffEmail);
  await setUpAuthenticator(page);

  await page.goto("/admin/careers/new");
  await page.getByLabel("Job title").fill(title);
  await page.getByLabel("Location").fill("Remote, Australia");
  await page.getByLabel("Type of work").selectOption("Part time");
  await page.getByLabel("Short summary").fill("Help homes across Australia start hosting students.");
  await page.getByLabel("Full description").fill("You'll talk to hosts every day.\n\n- Friendly\n- Organised");
  await page.getByRole("button", { name: "Save as draft" }).click();
  await expect(page.getByRole("status")).toContainText("Saved as a draft");
  await page.getByRole("button", { name: "Open for applications" }).click();
  await expect(page.getByRole("status")).toContainText("Job is open");

  // A visitor applies.
  const ctx = await browser.newContext();
  const visitor = await ctx.newPage();
  await freshVisitor(visitor);
  await visitor.goto("/careers");
  await visitor.getByRole("link", { name: new RegExp(title) }).click();
  await expect(visitor.getByRole("heading", { level: 1 })).toHaveText(title);
  await expect(visitor.getByRole("listitem").filter({ hasText: "Organised" })).toBeVisible();
  await visitor.getByLabel("Your name").fill("Sam Applicant");
  await visitor.getByLabel("Email").fill(`sam-${Date.now()}@example.com`);
  await visitor.getByLabel("Why are you interested in this role?").fill("I love helping people find somewhere to live near their studies.");
  await visitor.getByLabel(/CV or résumé/).setInputFiles({ name: "cv.txt", mimeType: "text/plain", buffer: Buffer.from("not a pdf") });
  await visitor.getByLabel(/I agree/).check();
  await visitor.getByRole("button", { name: "Send application" }).click();
  await expect(visitor.getByText("Please send your CV as a PDF or Word")).toBeVisible();
  await visitor.getByLabel(/CV or résumé/).setInputFiles({ name: "cv.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 test cv") });
  await visitor.getByRole("button", { name: "Send application" }).click();
  await expect(visitor.getByText("your application for")).toBeVisible();
  await ctx.close();

  // Staff open it, read the CV and decline without emailing.
  await page.reload();
  await page.getByRole("link", { name: /Sam Applicant/i }).click();
  const cv = await page.request.get(await page.getByRole("link", { name: "Open CV (PDF)" }).getAttribute("href") as string);
  expect(cv.status()).toBe(200);
  await page.getByLabel("Status").selectOption("declined");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status")).toContainText("Saved.");
  await expect(page.getByText("Deleted after the decision")).toBeVisible();
});
