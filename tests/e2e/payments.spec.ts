import { expect, test } from "./fixtures";
import { freshVisitor, setUpAuthenticator, signIn, signUpConfirmed, testDb } from "./helpers";

const sql = testDb();
test.afterAll(async () => sql.end());
test.beforeEach(async ({ page }) => freshVisitor(page));

test("staff record a police check fee and refund; the host gets receipts and a statement", async ({ page, browser }) => {
  const hostEmail = await signUpConfirmed(page, sql, "Pat Payer", "a host with a room");
  await sql`insert into host_profiles (user_id, status, town, suburb, postcode)
            select id, 'approved', 'Wagga Wagga', 'Kooringal', '2650' from users where email = ${hostEmail}`;
  await signIn(page, hostEmail);
  await expect(page).toHaveURL(/\/account$/);
  await page.goto("/host/payments");
  await expect(page.getByRole("heading", { name: "Payments", level: 1 })).toBeVisible();
  await expect(page.getByText("Nothing yet")).toBeVisible();
  await expect(page.getByText(/isn't registered for GST yet/)).toBeVisible();

  // Staff record the fee, with one typo they cancel first.
  const staffContext = await browser.newContext();
  const staff = await staffContext.newPage();
  await freshVisitor(staff);
  const staffEmail = await signUpConfirmed(staff, sql, "Max Money");
  await sql`insert into user_roles (user_id, role) select id, 'staff' from users where email = ${staffEmail}`;
  await sql`insert into staff_permissions (user_id, permission) select u.id, p::staff_permission from users u, unnest(enum_range(null::staff_permission)) p where u.email = ${staffEmail}`;
  await signIn(staff, staffEmail);
  await setUpAuthenticator(staff);
  const [{ id: hostId }] = await sql<{ id: string }[]>`select id from users where email = ${hostEmail}`;
  await staff.goto(`/admin/hosts/${encodeURIComponent(hostId!)}`);
  const money = staff.locator("div", { has: staff.getByRole("heading", { name: "Money", exact: true }) }).last();
  await money.getByLabel("Amount (dollars)").fill("abc");
  await money.getByLabel("How it was paid").fill("Card");
  await money.getByRole("button", { name: "Record fee" }).click();
  await expect(staff.getByText("Enter the fee in dollars, e.g. 59.90.")).toBeVisible();
  await money.getByLabel("Amount (dollars)").fill("599");
  await money.getByLabel("How it was paid").fill("Card");
  await money.getByRole("button", { name: "Record fee" }).click();
  await expect(staff.getByRole("status")).toContainText("Fee recorded.");
  await money.getByText("Cancel (mistake)").click();
  await money.getByLabel("What was wrong").fill("Typed 599 instead of 59.90");
  await money.getByRole("button", { name: /^Cancel SN-/i }).click();
  await expect(staff.getByRole("status")).toContainText("Entry cancelled");
  await money.getByLabel("Amount (dollars)").fill("59.90");
  await money.getByLabel("How it was paid").fill("Card");
  await money.getByRole("button", { name: "Record fee" }).click();
  await expect(staff.getByRole("status")).toContainText("Fee recorded.");
  await expect(money.getByText("Refund due after first hosting")).toBeVisible();

  // The host sees three receipts, opens the fee's.
  await page.reload();
  const receipts = page.locator("section", { has: page.getByRole("heading", { name: "Receipts" }) });
  await expect(receipts.getByRole("row")).toHaveCount(4); // header + fee + correction + mistaken fee
  await expect(receipts.getByText("Refunded after your first hosting")).toBeVisible();
  await expect(receipts.getByText("−$59.90")).toBeVisible();
  await receipts.getByRole("row", { name: /Police check fee.*−\$59\.90/ }).getByRole("link").click();
  await expect(page.getByRole("heading", { name: "Receipt", level: 1 })).toBeVisible();
  await expect(page.getByText("Pat Payer")).toBeVisible();
  await expect(page.getByText(/is not registered for GST/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Print or save as PDF" })).toBeVisible();
  const receiptUrl = page.url();

  // Another host can't open it.
  const otherContext = await browser.newContext();
  const other = await otherContext.newPage();
  await freshVisitor(other);
  const otherEmail = await signUpConfirmed(other, sql, "Nosy Host", "a host with a room");
  await signIn(other, otherEmail);
  await expect(other).toHaveURL(/\/account$/);
  await other.goto(receiptUrl);
  await expect(other.getByText("This page could not be found.")).toBeVisible();
  await expect(other.getByText("Pat Payer")).toHaveCount(0);
  await otherContext.close();

  // Staff refund it; the host gets a refund receipt and the fee shows refunded.
  await money.getByText("Record refund", { exact: true }).click();
  await money.getByLabel("How", { exact: true }).fill("Bank transfer");
  await money.getByRole("button", { name: "Record refund of $59.90" }).click();
  await expect(staff.getByRole("status")).toContainText("Refund recorded.");
  await staffContext.close();

  await page.goto("/host/payments");
  await expect(receipts.getByText("Refunded", { exact: true })).toBeVisible();
  await expect(receipts.getByText("+$59.90")).toBeVisible();

  // Statement: totals net to zero, and the CSV downloads.
  await page.getByRole("link", { name: /View or print.*statement/i }).first().click();
  await expect(page.getByRole("heading", { name: /^Statement / })).toBeVisible();
  await expect(page.getByRole("definition").filter({ hasText: "$0.00" })).toBeVisible(); // net
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download spreadsheet (CSV)" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^studynest-statement-\d{4}-\d{4}\.csv$/);
  const csv = await download.createReadStream().then(async (s) => {
    let text = "";
    for await (const chunk of s) text += chunk;
    return text;
  });
  expect(csv).toContain('"Police check fee refund"');
  expect(csv).toContain('"$59.90"');
});
