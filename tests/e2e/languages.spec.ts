import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";
import { freshVisitor, signIn, signUpConfirmed, testDb } from "./helpers";

// Runs with GOOGLE_TRANSLATE=on and a dummy key; the browser's calls to /api/translate are
// answered here, so Google is never contacted.
test("a visitor reads the site in another language and switches back", async ({ page }) => {
  test.skip(process.env.GOOGLE_TRANSLATE !== "on", "translation is switched off for this run");
  const asked: string[] = [];
  await page.route("**/api/translate", async (route) => {
    const { lang, texts } = route.request().postDataJSON() as { lang: string; texts: string[] };
    asked.push(...texts);
    await route.fulfill({ json: { translations: Object.fromEntries(texts.map((t) => [t, `${lang.toUpperCase()}·${t}`])), limited: false } });
  });
  await page.goto("/");
  const picker = page.getByRole("combobox", { name: "Language" });
  await picker.selectOption("vi");
  // Labels translate too (the "Main" menu becomes "VI·Main"), so find the menu by its tag.
  const nav = page.getByRole("banner").locator("nav").first();
  await expect(nav.getByRole("link", { name: "VI·Find a room" })).toBeVisible();
  await expect(page.getByRole("note")).toContainText("translated automatically by Google");
  await expect(page.locator("html")).toHaveAttribute("lang", "vi");
  expect(asked).not.toContain("StudyNest"); // the brand is marked translate="no"
  await page.emulateMedia({ reducedMotion: "reduce" });
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id} ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);

  // The choice is remembered on the next page, including text that streams in later.
  await nav.getByRole("link", { name: "VI·Find a room" }).click();
  await expect(page).toHaveURL(/\/rooms/);
  await expect(nav.getByRole("link", { name: "VI·Become a host" })).toBeVisible();

  // Arabic reads right to left.
  await picker.selectOption("ar");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(nav.getByRole("link", { name: "AR·Become a host" })).toBeVisible();

  await page.getByRole("button", { name: "Show in English" }).click();
  await expect(nav.getByRole("link", { name: "Become a Host", exact: true })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.locator("html")).toHaveAttribute("lang", "en-AU");
  await expect(page.getByRole("note")).toHaveCount(0);
});

// D-074: signed-in pages translate too, but messages and names never go to Google.
test("a signed-in member reads their pages in another language without sending their messages", async ({ page }) => {
  test.skip(process.env.GOOGLE_TRANSLATE !== "on", "translation is switched off for this run");
  const sql = testDb();
  await freshVisitor(page);
  const asked: string[] = [];
  await page.route("**/api/translate", async (route) => {
    const { lang, texts } = route.request().postDataJSON() as { lang: string; texts: string[] };
    asked.push(...texts);
    await route.fulfill({ json: { translations: Object.fromEntries(texts.map((t) => [t, `${lang.toUpperCase()}·${t}`])), limited: false } });
  });
  const email = await signUpConfirmed(page, sql, "Quinn Translate", "a host with a room");
  await signIn(page, email);
  await page.getByRole("navigation", { name: "Your StudyNest" }).getByRole("link", { name: /Messages/i }).click();
  const secret = `Private note ${Date.now()}`;
  await page.getByLabel("Subject").fill("Translation check");
  await page.getByRole("textbox", { name: "Message" }).fill(secret);
  await page.getByRole("button", { name: "Send Message" }).click();
  await expect(page.getByRole("log", { name: "Messages" }).getByText(secret)).toBeVisible();
  await page.getByRole("combobox", { name: "Language" }).selectOption("vi");
  await expect(page.getByRole("navigation", { name: "Your StudyNest" }).getByRole("link", { name: /VI·Messages/ })).toBeVisible();
  expect(asked.some((t) => t.includes(secret))).toBe(false);
  expect(asked.filter((t) => t.includes("Quinn"))).toEqual([]);
  await page.getByRole("button", { name: "Show in English" }).click();
  await sql.end();
});
