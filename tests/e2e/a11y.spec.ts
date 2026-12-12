import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { freshVisitor, signIn, signUpConfirmed, testDb } from "./helpers";

// Every host-facing page must pass automated WCAG 2.2 AA checks (axe), in both
// light and dark mode. Automated checks catch roughly a third of real issues, so
// keyboard and screen-reader behaviour is also covered in the feature tests.
const sql = testDb();
test.afterAll(async () => sql.end());
test.beforeEach(async ({ page }) => freshVisitor(page));

async function audit(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  if (process.env.A11Y_SHOTS) {
    const scheme = await page.evaluate(() => (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
    await page.screenshot({ path: `${process.env.A11Y_SHOTS}/${scheme}${path.replace(/[^a-z0-9]+/gi, "_")}.png`, fullPage: true });
  }
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  return results.violations.map((v) => ({
    path,
    id: v.id,
    impact: v.impact,
    help: v.help,
    nodes: v.nodes.slice(0, 3).map((n) => `${n.target.join(" ")} :: ${n.failureSummary?.split("\n")[1]?.trim() ?? ""}`),
  }));
}

for (const scheme of ["light", "dark"] as const) {
  test(`public and host pages pass automated accessibility checks (${scheme})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    // Park the mouse and let the new colour scheme settle, so a hover or half-applied theme isn't checked.
    await page.mouse.move(0, 0);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

    const found = [];
    for (const path of ["/", "/hosts", "/students", "/how-it-works", "/faq", "/contact", "/about", "/careers", "/sign-in", "/sign-up", "/rooms"]) {
      found.push(...(await audit(page, path)));
    }

    // A host still filling in their details.
    const draftEmail = await signUpConfirmed(page, sql, "Dana Draft", "a host with a room");
    await signIn(page, draftEmail);
    await expect(page).toHaveURL(/\/account$/);
    for (const path of ["/account", "/account/security", "/account/gender", "/host", "/host/about", "/host/home", "/host/permission", "/host/safety", "/host/messages"]) {
      found.push(...(await audit(page, path)));
    }
    // A renter who has said how they're allowed to host, with one document sent and one sent back.
    await sql`insert into host_profiles (user_id, authority, authority_confirmed_at) select id, 'tenant_with_consent', now() from users where email = ${draftEmail}
              on conflict (user_id) do update set authority = excluded.authority, authority_confirmed_at = excluded.authority_confirmed_at`;
    await sql`insert into property_proofs (host_id, document_type, storage_key, content_type, size_bytes)
              select id, 'lease', 'proofs/a11y-test.pdf', 'application/pdf', 100 from users where email = ${draftEmail}`;
    await sql`insert into property_proofs (host_id, document_type, status, content_type, size_bytes, reviewed_at, review_note, file_deleted_at)
              select id, 'landlord_consent', 'rejected', 'application/pdf', 100, now(), 'The letter needs your landlord''s signature.', now() from users where email = ${draftEmail}`;
    found.push(...(await audit(page, "/host/permission")));

    // A live room, so the search results and room page have something on them.
    await page.context().clearCookies();
    const liveHost = await signUpConfirmed(page, sql, "Lee Live", "a host with a room");
    const [{ id: liveHostId }] = await sql`select id from users where email = ${liveHost}`;
    await sql`insert into host_profiles (user_id, status, town, adults_in_home) values (${liveHostId}, 'approved', 'Wagga Wagga', 1)`;
    await sql`insert into host_background_checks (host_id, subject_name, subject_is_host, provider, status, checked_on, expires_on)
              values (${liveHostId}, 'Lee Live', true, 'manual', 'clear', '2026-01-01', '2099-01-01')`;
    const [{ id: liveRoom }] = await sql`insert into listings (host_id, status, accommodation_type, title, suburb, town, weekly_price_cents, bills_included)
              values (${liveHostId}, 'approved', 'room_in_home', 'Accessible test room', 'Kooringal', 'Wagga Wagga', 22000, true) returning id`;
    // A student filling in their profile.
    await page.context().clearCookies();
    const studentEmail = await signUpConfirmed(page, sql, "Sasha Student");
    await signIn(page, studentEmail);
    await expect(page).toHaveURL(/\/account$/);
    for (const path of ["/student", "/student/about", "/student/study", "/student/needs", "/student/living", "/student/emergency", "/rooms", `/rooms/${liveRoom}`, "/student/saved", "/student/messages", "/student/verify", "/student/income", "/student/applications", "/student/bookings"]) {
      found.push(...(await audit(page, path)));
    }

    // An approved host with a draft room and a payments page.
    await page.context().clearCookies();
    const hostEmail = await signUpConfirmed(page, sql, "Avery Approved", "a host with a room");
    await sql`insert into host_profiles (user_id, status, town, suburb, postcode)
              select id, 'approved', 'Wagga Wagga', 'Kooringal', '2650' from users where email = ${hostEmail}`;
    await signIn(page, hostEmail);
    await expect(page).toHaveURL(/\/account$/);
    await page.goto("/host");
    await page.getByRole("button", { name: "Add a room" }).click();
    await expect(page.getByRole("heading", { name: "New listing" })).toBeVisible();
    const listingPath = new URL(page.url()).pathname;
    for (const path of ["/host", listingPath, "/host/applications", "/host/bookings", "/host/payments", "/host/payments/statement"]) {
      found.push(...(await audit(page, path)));
    }

    if (found.length) console.log(JSON.stringify(found, null, 2));
    expect(found).toEqual([]);
  });
}

// Text size and high contrast (D-036): the switches work, survive a reload, and the
// page still passes checks with them on, in light and dark.
for (const scheme of ["light", "dark"] as const) {
  test(`large text and high contrast pass accessibility checks (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    // Park the mouse and let the new colour scheme settle, so a hover or half-applied theme isn't checked.
    await page.mouse.move(0, 0);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await page.goto("/");
    const footer = page.getByRole("contentinfo");
    await footer.getByRole("button", { name: "Largest text" }).click();
    await footer.getByRole("button", { name: "High contrast" }).click();
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-text", "larger");
    await expect(page.locator("html")).toHaveAttribute("data-contrast", "more");
    await expect(page.getByRole("contentinfo").getByRole("button", { name: "High contrast" })).toHaveAttribute("aria-pressed", "true");
    const found = [];
    for (const path of ["/", "/rooms", "/sign-up", "/contact"]) found.push(...(await audit(page, path)));
    expect(found).toEqual([]);
  });
}
