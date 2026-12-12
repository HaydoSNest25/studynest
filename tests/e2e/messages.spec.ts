import { expect, test } from "./fixtures";
import { freshVisitor, setUpAuthenticator, signIn, signUpConfirmed, testDb } from "./helpers";

const sql = testDb();
test.afterAll(async () => sql.end());
test.beforeEach(async ({ page }) => freshVisitor(page));

test("a host messages the team, staff reply and handle a report", async ({ page, browser }) => {
  // --- Host writes to the team ---
  const hostEmail = await signUpConfirmed(page, sql, "Morgan Host", "a host with a room");
  await signIn(page, hostEmail);
  await page.getByRole("navigation", { name: "Your StudyNest" }).getByRole("link", { name: /Messages/i }).click();
  await expect(page.getByRole("heading", { name: "Messages", level: 1 })).toBeVisible();
  await expect(page.getByText("No messages yet")).toBeVisible();
  const subject = `Bond question ${Date.now()}`;
  await page.getByLabel("Subject").fill(subject);
  await page.getByRole("textbox", { name: "Message" }).fill("Do I need to collect a bond for a room in my home?");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByRole("heading", { name: subject })).toBeVisible();
  await expect(page.getByRole("log", { name: "Messages" }).getByText("Do I need to collect a bond")).toBeVisible();

  // --- Staff answer it ---
  const staffContext = await browser.newContext();
  const staff = await staffContext.newPage();
  await freshVisitor(staff);
  const staffEmail = await signUpConfirmed(staff, sql, "Jo Staff");
  await sql`insert into user_roles (user_id, role) select id, 'staff' from users where email = ${staffEmail}`;
  await sql`insert into staff_permissions (user_id, permission) select u.id, p::staff_permission from users u, unnest(enum_range(null::staff_permission)) p where u.email = ${staffEmail}`;
  await signIn(staff, staffEmail);
  await setUpAuthenticator(staff);
  await staff.goto("/admin/messages?show=unread");
  await staff.getByRole("link", { name: new RegExp(subject) }).click();
  await expect(staff.getByRole("log", { name: "Messages" }).getByText("Do I need to collect a bond")).toBeVisible();
  await staff.getByRole("textbox", { name: "Message" }).fill("No bond for a room in your home. We'll explain the rest on a call.");
  await staff.getByRole("button", { name: "Send reply as StudyNest team" }).click();
  await expect(staff.getByRole("status")).toContainText("Reply sent.");

  // --- The host's open conversation picks up the reply live, and shows their message was seen ---
  await expect(page.getByRole("log", { name: "Messages" }).getByText("No bond for a room in your home.")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Seen by the team")).toBeAttached({ timeout: 15_000 });

  // --- Host reports the reply (to exercise the safety flow). It was read live, so nothing is unread. ---
  await page.goto("/host/messages");
  await expect(page.getByText(/new messages/)).toHaveCount(0);
  await page.getByRole("link", { name: new RegExp(subject) }).click();
  await expect(page.getByRole("log", { name: "Messages" }).getByText("No bond for a room in your home.")).toBeVisible();
  await page.getByText("Report", { exact: true }).click();
  await page.getByPlaceholder("What's wrong?").fill("Testing the report button");
  await page.getByRole("button", { name: "Report message" }).click();
  await expect(page.getByText("Thanks. Our team will look at that message.")).toBeVisible();

  // --- Staff dismiss the report and close the conversation ---
  await staff.goto("/admin/messages/reports");
  const report = staff.getByRole("listitem").filter({ hasText: "Testing the report button" });
  await report.getByRole("button", { name: "Dismiss report" }).click();
  await expect(staff.getByRole("status")).toContainText("Report dismissed.");
  await staff.goto("/admin/messages");
  await staff.getByRole("link", { name: new RegExp(subject) }).click();
  await staff.getByRole("button", { name: "Close conversation" }).click();
  await expect(staff.getByRole("status")).toContainText("Conversation closed.");
  await staffContext.close();

  await page.reload();
  await expect(page.getByText("This conversation is closed.")).toBeVisible();
});
