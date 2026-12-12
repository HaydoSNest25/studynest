import { expect, test } from "./fixtures";
import { freshVisitor, signIn, signUpConfirmed, testDb } from "./helpers";

const sql = testDb();
test.afterAll(async () => sql.end());
test.beforeEach(async ({ page }) => freshVisitor(page));

test("a student finds a live room, saves it and asks the host a question", async ({ page, browser }) => {
  // --- A host whose room is live: approved host, approved room, clear police check ---
  const hostContext = await browser.newContext();
  const host = await hostContext.newPage();
  await freshVisitor(host);
  const hostEmail = await signUpConfirmed(host, sql, "Quinn Host", "a host with a room");
  const [{ id: hostId }] = await sql`select id from users where email = ${hostEmail}`;
  await sql`insert into profiles (user_id, given_name) values (${hostId}, 'Quinn') on conflict (user_id) do update set given_name = 'Quinn'`;
  await sql`insert into host_profiles (user_id, status, town, suburb, postcode, adults_in_home) values (${hostId}, 'approved', 'Wagga Wagga', 'Kooringal', '2650', 1)`;
  await sql`insert into host_background_checks (host_id, subject_name, subject_is_host, provider, status, checked_on, expires_on)
            values (${hostId}, 'Quinn Host', true, 'manual', 'clear', '2026-01-01', '2099-01-01')`;
  const title = `Sunny room ${Date.now()}`;
  const [{ id: roomId }] = await sql`insert into listings (host_id, status, accommodation_type, title, description, suburb, town, street_address,
              weekly_price_cents, bills_included, furnishing, bathroom, parking, pets_allowed, smoking_allowed, available_from, min_weeks, confirmed_at)
            values (${hostId}, 'approved', 'room_in_home', ${title}, 'A bright room near the shops.', 'Kooringal', 'Wagga Wagga', '7 Hidden Lane',
              21000, true, 'furnished', 'shared', 'street', false, false, '2027-02-01', 4, now())
            returning id`;

  // --- Anyone can browse, but the street address never shows ---
  await page.goto("/rooms?town=Wagga+Wagga&sort=newest");
  await expect(page.getByRole("heading", { name: "Find a room" })).toBeVisible();
  await page.getByRole("link", { name: title, exact: true }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByText("Hosted by Quinn")).toBeVisible();
  await expect(page.getByText("Host police-checked")).toBeVisible();
  await expect(page.getByText("7 Hidden Lane")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Create a free student account" })).toBeVisible();

  // --- Travel times to a campus: our estimates (Google Routes is off in tests), no address leaks ---
  await sql`update listings set latitude = -35.1082, longitude = 147.3598 where id = ${roomId}`;
  const [{ id: campusId }] = await sql`insert into campuses (name, institution, town, address, latitude, longitude)
            values (${`Wagga ${Date.now()}`}, 'Test Uni', 'Wagga Wagga', 'Boorooma St, Wagga Wagga', -35.0586, 147.3486) returning id`;
  await page.goto(`/rooms/${roomId}?to=${campusId}#travel`);
  const travel = page.getByRole("region", { name: "Getting there" });
  await expect(travel.getByText("Cycling", { exact: true })).toBeVisible();
  await expect(travel.getByText("Our estimate").first()).toBeVisible();
  await expect(travel.getByText("Check the timetable for this trip.")).toBeVisible();
  await expect(page.locator("body")).not.toContainText("-35.1082");

  // --- A student filters, saves and asks ---
  const email = await signUpConfirmed(page, sql, "Rae Student");
  await signIn(page, email);
  await expect(page).toHaveURL(/\/account$/);
  await page.goto("/rooms");
  // Wait until the page has finished loading and hydrating, or a click can land on
  // markup that React is about to replace.
  await page.waitForLoadState("networkidle");
  const filters = page.getByRole("form", { name: "Search filters" });
  // A student's profile may already have set up a search, which shows folded.
  const edit = filters.getByRole("button", { name: "Edit Search" });
  await expect(async () => {
    if (await edit.isVisible()) await edit.click();
    await expect(filters.getByLabel("Most a week ($)")).toBeVisible({ timeout: 1000 });
  }).toPass();
  await filters.getByLabel("Most a week ($)").fill("200");
  await filters.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByRole("link", { name: title, exact: true })).toHaveCount(0);
  // Once a search is set up, the bar folds to one line until you choose Edit search.
  await expect(filters.getByText("Up to $200", { exact: true })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await filters.getByRole("button", { name: "Edit Search" }).click();
  await filters.getByLabel("Most a week ($)").fill("220");
  await filters.getByRole("button", { name: "Search", exact: true }).click();
  // Wait for the new search to load, or the Bills link still carries the old $200 limit.
  await expect(page).toHaveURL(/maxPrice=220/);
  await expect(filters.getByText("Up to $220", { exact: true })).toBeVisible();
  await filters.getByRole("link", { name: "Bills included" }).click();
  await expect(page).toHaveURL(/bills=1/);
  await page.getByRole("button", { name: `Save ${title}` }).click();
  await expect(page.getByRole("button", { name: `Saved ${title}` })).toHaveAttribute("aria-pressed", "true");

  await page.goto("/student/saved");
  await page.getByRole("link", { name: title, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/rooms/${roomId}$`));
  await page.getByLabel("Message").fill("Hi Quinn, is the room still free in February? Call me on 0412 345 678.");
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(page).toHaveURL(/\/student\/messages\/\d+\?sent=1$/);
  await expect(page.getByText("Hi Quinn, is the room still free in February?")).toBeVisible();
  await expect(page.getByText("0412 345 678")).toHaveCount(0);

  // --- The host sees the question in their messages ---
  await signIn(host, hostEmail);
  await expect(host).toHaveURL(/\/account$/);
  await host.goto("/host/messages");
  await host.getByRole("link", { name: new RegExp(`Question about: ${title}`) }).click();
  await expect(host.getByRole("log", { name: "Messages" }).getByText("is the room still free in February?")).toBeVisible();
  await hostContext.close();
});

test("rooms that aren't live can't be opened", async ({ page }) => {
  const hostEmail = await signUpConfirmed(page, sql, "Uma Unchecked", "a host with a room");
  const [{ id: hostId }] = await sql`select id from users where email = ${hostEmail}`;
  await sql`insert into host_profiles (user_id, status, town) values (${hostId}, 'approved', 'Wagga Wagga')`;
  const [{ id }] = await sql`insert into listings (host_id, status, accommodation_type, title, suburb, town, weekly_price_cents)
            values (${hostId}, 'approved', 'room_in_home', 'No police check yet', 'Kooringal', 'Wagga Wagga', 20000) returning id`;
  await page.goto(`/rooms/${id}`);
  await expect(page.getByText("This page could not be found")).toBeVisible();
  await expect(page.getByText("No police check yet")).toHaveCount(0);
});
