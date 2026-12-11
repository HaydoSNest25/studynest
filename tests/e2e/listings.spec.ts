import { expect, test } from "./fixtures";
import { freshVisitor, setUpAuthenticator, signIn, signUpConfirmed, testDb } from "./helpers";

const sql = testDb();
test.afterAll(async () => sql.end());
test.beforeEach(async ({ page }) => freshVisitor(page));

test("an approved host adds a room, staff approve it, and the host can pause it", async ({ page, browser }) => {
  const title = `Quiet room near the hospital ${Date.now()}`;
  const hostEmail = await signUpConfirmed(page, sql, "Lee Host", "a host with a room");
  await sql`insert into host_profiles (user_id, status, town, suburb, postcode)
            select id, 'approved', 'Wagga Wagga', 'Kooringal', '2650' from users where email = ${hostEmail}`;
  await signIn(page, hostEmail);
  await expect(page).toHaveURL(/\/account$/);
  await page.goto("/host");
  await expect(page.getByText("0 of 4 student places used.")).toBeVisible();
  await page.getByRole("button", { name: "Add a room" }).click();
  await expect(page.getByRole("heading", { name: "New listing" })).toBeVisible();
  await expect(page.getByLabel("Suburb")).toHaveValue("Kooringal"); // prefilled from their details
  await expect(page.getByRole("button", { name: "Send for review" })).toBeDisabled();

  await page.getByLabel(/A room in my home/).check();
  await page.getByLabel("Headline").fill(title);
  await page.getByLabel("Description").fill("A bright, quiet furnished room with a desk and a garden view, a short drive from the hospital and close to buses.");
  await page.getByLabel("Street address").fill("7 Sample Avenue");
  await page.getByLabel("Weekly price per student ($)").fill("2.505");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(/Enter a weekly price in dollars/)).toBeVisible();
  await expect(page.getByLabel("Headline")).toHaveValue(title);
  await page.getByLabel("Weekly price per student ($)").fill("250");
  await page.getByRole("group", { name: /bills/ }).getByLabel("Yes").check();
  await page.getByLabel("Furniture").selectOption("furnished");
  await page.getByLabel("Bathroom", { exact: true }).selectOption("shared");
  await page.getByLabel("Kitchen").selectOption("full");
  await page.getByLabel("Parking").selectOption("street");
  await page.getByRole("group", { name: "Laundry access?" }).getByLabel("Yes").check();
  await page.getByRole("group", { name: "Wi-Fi or internet?" }).getByLabel("Yes").check();
  await page.getByLabel("Available from").fill("2027-02-01");
  await page.getByLabel("Shortest stay (weeks)").fill("4");
  await page.getByRole("group", { name: /bring a pet/ }).getByLabel("No").check();
  await page.getByRole("group", { name: /smoking/ }).getByLabel("No").check();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status")).toContainText("Saved.");
  await expect(page.getByText(/Still to answer: At least one photo\./)).toBeVisible();

  // Add a photo: the browser makes a real JPEG, as a phone camera would.
  const photo = await page.evaluate(async () => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 1200, height: 900 });
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#027D8E";
    ctx.fillRect(0, 0, 1200, 900);
    const blob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), "image/jpeg", 0.9));
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  });
  await page.getByLabel("Add photos").setInputFiles({ name: "room.jpg", mimeType: "image/jpeg", buffer: Buffer.from(photo) });
  await expect(page.getByText("1 photo uploaded.")).toBeVisible();
  const img = page.getByRole("img", { name: "Photo 1 of this listing" });
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(1200);
  // Someone who isn't signed in can't fetch it.
  const src = await img.getAttribute("src");
  expect((await page.request.get(src!)).status()).toBe(200);
  const stranger = await browser.newContext();
  expect((await stranger.request.get(new URL(src!, page.url()).toString())).status()).toBe(404);
  await stranger.close();

  // The fee comes from the settings table: $250 less 13% is $217.50.
  await expect(page.getByText("$217.50")).toBeVisible();
  await page.getByRole("button", { name: "Send for review" }).click();
  await expect(page.getByText("Sent to our team")).toBeVisible();
  const [listing] = await sql`select l.id, l.weekly_price_cents from listings l join users u on u.id = l.host_id where u.email = ${hostEmail}`;
  expect(listing!.weekly_price_cents).toBe(25000);

  // Staff approve it.
  const staffContext = await browser.newContext();
  const staff = await staffContext.newPage();
  await freshVisitor(staff);
  const staffEmail = await signUpConfirmed(staff, sql, "Max Staff");
  await sql`insert into user_roles (user_id, role) select id, 'staff' from users where email = ${staffEmail}`;
  await sql`insert into staff_permissions (user_id, permission) select u.id, p::staff_permission from users u, unnest(enum_range(null::staff_permission)) p where u.email = ${staffEmail}`;
  await signIn(staff, staffEmail);
  await setUpAuthenticator(staff);
  await staff.goto("/admin/listings?status=submitted");
  await staff.getByRole("link", { name: new RegExp(title) }).click();
  await expect(staff.getByText("7 Sample Avenue")).toBeVisible(); // staff see the private address
  // Not without a police check for the host.
  await staff.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(staff.getByRole("alert").filter({ hasText: "current clear police check" })).toBeVisible();
  const listingUrl = staff.url().split("?")[0]!;
  const [host] = await sql`select id from users where email = ${hostEmail}`;
  await staff.goto(`/admin/hosts/${host!.id}`);
  await staff.getByLabel("Full name on the certificate").fill("Lee Host");
  await staff.getByLabel("The host").check();
  await staff.getByLabel("Date on the certificate").fill(new Date().toISOString().slice(0, 10));
  await staff.getByLabel("Outcome").selectOption("clear");
  await staff.getByRole("button", { name: "Record police check" }).click();
  await expect(staff.getByRole("status")).toContainText("Police check recorded.");
  await expect(staff.getByText(/All 1 adults clear until/)).toBeVisible();
  await staff.goto(listingUrl);
  await staff.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(staff.getByRole("status")).toContainText("Decision saved.");
  // The town now shows live supply in the report.
  await staff.goto("/admin/supply");
  await expect(staff.getByRole("rowheader", { name: "Wagga Wagga" })).toBeVisible();
  await staffContext.close();

  // The host's dashboard counts the live room and its estimated payout.
  await page.goto("/host");
  const payoutStat = page.locator("div", { has: page.getByText("Estimated weekly payout") }).last();
  await expect(payoutStat).toContainText("$217.50");
  await expect(page.getByRole("heading", { name: "Next steps" })).toHaveCount(0);

  // Host pauses it.
  await page.goto(`/host/listings/${listing!.id}`);
  await expect(page.getByText("Status: Approved")).toBeVisible();
  await page.getByRole("button", { name: "Pause listing" }).click();
  await expect(page.getByText("Status: Paused")).toBeVisible();

  // A new price updates the listing straight away; no new review needed.
  await page.getByLabel("Weekly price per student ($)").fill("260");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved. Your changes are live.")).toBeVisible();
  await expect(page.getByText("Status: Paused")).toBeVisible();

  // Duplicating makes a new draft to finish and send.
  await page.getByRole("button", { name: "Duplicate this listing" }).click();
  await expect(page.getByText("This is a copy of your other listing.")).toBeVisible();
  await expect(page.getByText("Status: Draft")).toBeVisible();
  await expect(page.getByLabel("Headline")).toHaveValue(`${title} (copy)`);

  // A profile photo waits for the team to check it.
  await page.goto("/host");
  await page.waitForLoadState("networkidle"); // the uploader works once the page is interactive
  await page.getByLabel("Add a photo of you").setInputFiles({ name: "me.jpg", mimeType: "image/jpeg", buffer: Buffer.from(photo) });
  await expect(page.getByText("Photo waiting for our team to check")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("img", { name: "Your profile photo" })).toBeVisible();

  // Hosts can download their listings and everything we hold about them.
  await expect(page.getByRole("link", { name: "Download as spreadsheet (CSV)" })).toBeVisible();
  const csv = await page.request.get("/host/listings-export");
  expect(csv.headers()["content-type"]).toContain("text/csv");
  expect(await csv.text()).toContain(title);
  const mine = await (await page.request.get("/account/my-data")).json();
  expect(mine.account.email).toBe(hostEmail);
  expect(mine.listings.length).toBe(2);
});

test("hosts who aren't approved yet can't add rooms", async ({ page }) => {
  const email = await signUpConfirmed(page, sql, "New Host", "a host with a room");
  await signIn(page, email);
  await expect(page).toHaveURL(/\/account$/);
  await page.goto("/host");
  await expect(page.getByRole("button", { name: "Add a room" })).toHaveCount(0);
});
