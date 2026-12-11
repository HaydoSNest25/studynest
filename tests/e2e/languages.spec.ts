import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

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
  await expect(nav.getByRole("link", { name: "Become a host", exact: true })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.locator("html")).toHaveAttribute("lang", "en-AU");
  await expect(page.getByRole("note")).toHaveCount(0);
});
