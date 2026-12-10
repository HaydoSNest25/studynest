import { expect, test } from "./fixtures";

test("home page loads with security headers and stays out of search engines", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("spare room");
  const headers = response!.headers();
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-powered-by"]).toBeUndefined();
  const csp = headers["content-security-policy"];
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).not.toContain("unsafe-eval");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
});

test("health endpoint responds", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(response.ok()).toBe(true);
  expect(await response.json()).toEqual({ status: "ok" });
});

test("robots.txt blocks crawlers while private", async ({ request }) => {
  const body = await (await request.get("/robots.txt")).text();
  expect(body).toMatch(/Disallow: \//);
});

test("the map frame has its own policy and is closed to strangers", async ({ request }) => {
  const res = await request.get("/maps/area?lat=-35.1&lng=147.3&r=900");
  expect(res.status()).toBe(404);
  expect(res.headers()["content-security-policy"]).toContain("frame-ancestors 'self'");
  expect(res.headers()["x-frame-options"]).toBe("SAMEORIGIN");
  // Every other page keeps the strict policy without Google's allowances.
  const home = await request.get("/");
  expect(home.headers()["content-security-policy"]).not.toContain("googleapis");
});
