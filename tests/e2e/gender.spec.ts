import { expect, test } from "./fixtures";
import { freshVisitor, signIn, signUpConfirmed, testDb } from "./helpers";

const sql = testDb();
test.afterAll(async () => sql.end());

test("only a woman host can choose a women-only home, and pronouns are optional", async ({ page }) => {
  await freshVisitor(page);
  const email = await signUpConfirmed(page, sql, "Hana Host", "a host with a room");
  await sql`insert into host_profiles (user_id) select id from users where email = ${email} on conflict do nothing`;
  await signIn(page, email);
  await expect(page).not.toHaveURL(/sign-in/);
  await page.goto("/account/gender");
  const household = page.getByRole("group");
  await expect(household.getByLabel(/Open to anyone/)).toBeVisible();
  await expect(household.getByLabel(/Women-only home/)).toHaveCount(0);

  await page.getByLabel("Gender (optional)").selectOption("man");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Saved.");
  await expect(household.getByLabel(/Women-only home/)).toHaveCount(0);
  await expect(household.getByLabel(/Men-only home/)).toBeVisible();

  await page.getByLabel("Gender (optional)").selectOption("woman");
  await page.getByLabel("Pronouns (optional)").fill("she/her");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await household.getByLabel(/Women-only home/).check();
  await page.getByRole("button", { name: "Save household" }).click();
  await expect(page.getByText("Household saved.")).toBeVisible();
  const [row] = await sql`select h.household_gender, p.pronouns from host_profiles h join users u on u.id = h.user_id join profiles p on p.user_id = u.id where u.email = ${email}`;
  expect(row).toMatchObject({ household_gender: "women", pronouns: "she/her" });
});
