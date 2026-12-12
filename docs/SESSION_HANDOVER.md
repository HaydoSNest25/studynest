# Session handover

## Latest: 12 Dec 2026 evening (public pre-launch site)
- D-079: `PUBLIC_SITE_HOSTS` turns studynest.au into a marketing-only site (proxy in `src/proxy.ts`, rules in
  `src/lib/public-site.ts`), "Register Your Interest" goes to the contact form. Go-live steps in DEPLOYMENT.md
  (Vercel Pro, env var, move the domain, Standard Protection, GoDaddy DNS). All need Hayden's yes.
- Staged opening: `PUBLIC_SIGNUPS=on` opens account creation only (login cookies dropped on the public domain),
  `PUBLIC_LOGIN=on` opens the full app. `AUTH_EXTRA_ORIGINS` keeps staff sign-in on vercel.app once
  BETTER_AUTH_URL moves to studynest.au. Stage steps in DEPLOYMENT.md. Unit tests not run locally (no install).

## 12 Dec 2026 late morning (launch gaps, Hayden's 11:16am list)
- D-078 photos in account menu + staff team photos in chat (migration 0052). Wording: agreement template only, rent transfer facilitated, students choose places.
- D-077: own translation removed (migration 0051 drops the cache tables); Hayden can delete GOOGLE_TRANSLATE* env vars in Vercel.
- D-075 tenancies/occupancy/bonds (migration 0049) and D-076 NCC police checks (migration 0050). Hayden: Migrate; NCC keys (test mode) + webhook token when NCC is set up.
- D-074 signed-in translation: picker in AppShell; personal data marked translate="no"; legal and money documents stay English. No migration.
- D-072 refunds (migration 0047) and D-073 chat upgrades (migration 0048). Hayden runs Migrate after merge. Cancellation settings are editable in Fees and Rates.
- D-071 per-state room caps (NSW 4, VIC 3, SA 1, others 4) in Fees and rates; migration 0046 rebuilds the setting-key enum.
- D-065 uptime workflow (.github/workflows/uptime.yml). Hayden: add repository variable UPTIME_URL.
- D-066 own analytics (page_views, /api/a beacon, Admin > Analytics, needs Marketing job).
- D-067 host identity: people need Stripe Identity; organisations give ABN + 3 document types.
- D-068 student photo ID once before the first application (/student/identity).
- D-069 live chat in the Message Us button for students/hosts; staff heartbeat + pop-up.
- D-070 card/direct debit only for Featured or bank transfer/Centrepay hosts.
- Statement and documents fit the page when printed. Migration 0046.
- Still to do from the list: translate signed-in areas, cancellation policy + refund buttons, other states'
  rules research, granny flat/organisation agreements + bonds, National Crime Check API (needs keys).

## 12 Dec 2026 morning (Hayden's 10:32am list)
- PR 48 (languages, 0044) merged. New PR: D-062 to D-064, migration 0045. After merge: Migrate.
- Fixed: search bar typing and position, photo arrows, collapsible student profile tile, centred portal
  menus, account menu closes on click-away and after choosing a page, police check is host-only.
- New: G'day greeting (hello in the chosen language), redesigned chat button/panel and emails, enterprise
  receipts + student rent receipts, invoice details with ABN, host types incl. organisations, Title Case.
- Payments: webhook + daily sweep, fee invoices payable by card, card or direct debit on file for hosts
  (required before sending a room for review), auto-charged fee invoices and featured rooms.
- Hayden to do in Vercel (optional but recommended): add Stripe webhook endpoints
  (https://<site>/api/stripe/webhook, events checkout.session.completed and
  checkout.session.async_payment_succeeded; one for "Your account", one for "Connected accounts") and set
  STRIPE_WEBHOOK_SECRET / STRIPE_CONNECT_WEBHOOK_SECRET. Turn on BECS Direct Debit in Stripe test mode.
- Lawyer: auto-charge authority wording (D-064), occupancy agreements for boarding houses/student residences.
- Local dev gotcha: Postgres enum values can't be removed, so re-generating a migration that adds enum values
  needs the dev DB patched by hand (apply the SQL minus ADD VALUE, then insert the migration hash).

## 11 Dec 2026 night, batch D2
- PR 46 merged (batch C + chat). Hayden: Migrate (0041), then "Make me the owner".
- Batch D2 (D-059, migration 0042): detailed review ratings + reference letters (bookings page,
  /student/references, public /references/[code], Admin > Reviews hide/show). After merge: Migrate.
- Fixed CI flake: every axe check now emulates reduced motion (nav links were caught mid colour
  transition); rooms.spec scopes the message check to the chat log (inbox preview duplicates the text).
- Batch D3 (D-060, migration 0043) added to the same PR: Admin > Ads and partners (ad spaces off by default,
  labelled direct ads with daily view/click counts, partner links), public /deals page, /go redirects.
  Also fixed CI build: /references/[code] now awaits connection() before touching the DB.
- Hayden chose direct ads only (no AdSense) on 12 Dec.
- Languages (D-061, migration 0044): language menu on public pages, Google Cloud Translation with cache +
  monthly cap. Hayden to switch on: enable Cloud Translation API in Google Cloud, allow it on the server key
  (or make GOOGLE_TRANSLATE_KEY), then set GOOGLE_TRANSLATE=on in Vercel and redeploy. CI e2e runs with
  GOOGLE_TRANSLATE=on and a dummy key; the browser test answers /api/translate itself.
- Privacy policy draft should mention: public page text (not personal data) goes to Google for translation.

## 11 Dec 2026 evening, 6:36pm list batch B
- PR 41 (batch A) merged. Hayden to run Migrate (0036-0038), enable Routes API on the server key,
  set GOOGLE_ROUTES=on.
- Batch B: landing page redesign with Unsplash photos, photo heroes on Students/Hosts, About page,
  Careers (public list + job page + apply form, Admin > Careers, D-054, migration 0039), sitemap now
  lists About/Careers/Rooms/Support and open jobs, footer links About and Careers.
- PR 42 (batch B) merged. Then: gender, pronouns and same-gender households (D-055, migration 0040)
  and the sign-in/sign-up redesign (split photo layout, AuthCard in src/components/form.tsx).
- PR 43 merged. Supply and demand analytics (D-056, no migration) + sign-up tile wording.
- PR 44 merged. Profile and onboarding step redesign (no migration): shared StepShell/StepCard/
  StepProgress in src/components/app/step-shell.tsx, tile-style Choice/Checkboxes/Consent and
  BUTTON in src/components/fields.tsx, used by student and host section pages and overviews.
- PR 45 merged. Batch C (D-057, migration 0041): owner level + job presets, staff tasks with
  assign boxes on record pages and "My tasks", de-identified security export. After merge: Migrate,
  then Hayden presses "Make me the owner" in Admin > All accounts.
- Chat upgrade (D-058, no migration) added to the same PR: live updates by polling, Seen, day
  groups, New divider, inbox previews, Enter to send, host quick replies.
- Next (was batch C) (staff levels,
  task assignment, de-identified export), batch D (chat, ad slots, affiliates, reviews + references),
  languages (Google Cloud Translation, free tier, Hayden approved).

## 11 Dec 2026 evening, 6:36pm list batch A
Calendar popover now portals to body with fixed positioning (never clipped), search bar folds to a summary
line (`collapsible-search.tsx`) and the last search is remembered per tab (`search-memory.tsx`), one compact
`SiteFooter` everywhere (`compact` in app shell), social links in `src/lib/company.ts` SOCIAL, pointer cursor
rules in globals.css, error log key-scrubber no longer eats `resolved_at`, travel times D-053. Next: batch B
(landing redesign with Unsplash photos, SEO/sitemap, About, Careers), C (roles + assignment + security export),
D (chat, ad slots, affiliates, reviews), languages via Google Cloud Translation free tier (approved).

## 11 Dec 2026, batch 2b (marketplace wording, repairs, photos, price check, house rules)
D-049 to D-052, migrations 0036-0037. Repairs: `src/modules/maintenance/maintenance.ts`, booking page
section `#repairs`, `/admin/maintenance` (view only). Card photo carousel `src/components/rooms/card-photos.tsx`,
room gallery with zoom/pan `photo-gallery.tsx`. Price check `src/modules/pricing/price-check.ts` (also
`priceBand` on search results). House rules `src/modules/listings/house-rules.ts` (feeds the agreement). Travel times D-053
`src/modules/travel/travel.ts` + `src/components/rooms/travel-panel.tsx` (env GOOGLE_ROUTES=on to use Google).
Next batches: detailed reviews + reference letters, referrals + affiliates, host and supply analytics +
de-identified export, more listing types, own matching/fraud scoring, Stripe Identity + e-signing upgrades.

## 11 Dec 2026, batch 2 (security)
D-047 staff jobs (`src/modules/security/permissions.ts`, `requireStaff(job)` in `src/modules/auth/server.ts`,
menu list in `src/app/admin/admin-nav-items.ts`; keep it out of the client file), D-048 security monitor
(`src/modules/security/events.ts`, Admin > Security, auth route wrapper records failures), migration 0035.
E2E tests that make staff must also insert staff_permissions.

## 11 Dec 2026, 4:30pm list (batch 1 of 7)
D-044 to D-046, migration 0034. Brand date picker everywhere (`src/components/date-input.tsx`), More
filters as a dropdown panel, journey tiles celebrate once then close (`journey-done.tsx`), rent
schedule tabs + 8 per page + CSV (`/bookings/[id]/payments.csv`), sign out with confirm in account
menus (`quick-sign-out.tsx`), admin lists as separate cards, activity log page numbers, `/support`,
"Message us" widget. Still to come from Hayden's list: staff permissions + security monitor,
detailed reviews + reference letters, referrals + affiliates, host analytics + de-identified export,
more listing types, own matching/fraud scoring (AI provider switch later), Stripe Identity and
e-signing upgrades.

## Latest: 11 Dec 2026 afternoon (search redesign, featured rooms, nationwide)
D-039 to D-043, migration 0033. Room search redesigned (`src/app/(site)/rooms/page.tsx`, paging in
`src/modules/search/results-page.ts`), featured rooms (`src/modules/featured/`, off until Hayden sets a
weekly price in Fees and rates), report a room (`src/modules/listing-reports/`, Admin > Listing
reports), cookies page + map consent, Fees and rates tiles, admin list paging (`src/lib/paginate.ts`),
state rules for a nationwide launch, company details in `src/lib/company.ts`, header keeps the
account link on public pages. After merge: run Migrate (0033).

## Phase 3 (student side), started 10 Dec 2026
Plan: https://claude.ai/artifact/8MEmUw3XePi9DZ2ZAkS7fj, decisions in D-017. M18 = student profile
(`src/modules/students/profile.ts`, `src/app/student/`, staff campuses at `/admin/campuses`, migration
0016). Shared form fields now live in `src/components/fields.tsx`. M19 + M20 (D-018, migration 0017):
public search `/rooms` and room pages `/rooms/[id]` (`src/modules/search/search.ts`: filters, live-room
rule, explainable `matchListing`), saved rooms `/student/saved`, "Ask the host" starts an enquiry
(`startEnquiry` in messaging; email alert via `src/modules/messaging/notify.ts`), student inbox
`/student/messages`. Listing and host photos are public only while the room is live.
Student verification + access needs (D-019, migration 0018): `src/modules/students/verification.ts`,
`/student/verify`, staff queue `/admin/students`, staff-only file route `/api/student-docs/[id]`
(same CSP as host proofs), access list in `src/modules/access/` (labels.ts is client-safe).
M21 (D-020, migration 0019): `src/modules/applications/`, `src/modules/affordability/` (calc.ts is
pure and client-safe; the staff calculator at `/admin/students/[id]` uses it live and the server
recomputes on save). Student pages `/student/applications`, `/student/income`; host
`/host/applications`; staff-only file route `/api/income-docs/[id]`.
M22 (D-021, migration 0020): `src/modules/agreements/` (draft lodger wording in templates/),
offer form on the host application page, shared agreement page `/agreements/[id]` (print/PDF),
Admin > Agreements (wording, lawyer approval, recent offers).
M23 (D-022, migration 0021): `src/modules/bookings/` (bookings.ts schedule/pay/confirm, checkout.ts
Stripe Checkout direct charges). Pages `/bookings/[id]` (shared), `/student/bookings`,
`/host/bookings`, `/admin/bookings`, public pay link `/pay/[token]`, GET routes `/pay/start` (redirects
to Stripe; a link, not a form, because of CSP form-action) and `/pay/return` (asks Stripe, records
once). Listing field `stra_number`. No webhooks yet: a payment made but never returned from is picked
up by "check again" on the booking page.
M24 (D-023, migration 0022): `src/modules/stays/` (notice, cancel unpaid, finishStays on read,
reviews with a blind period, problems). Booking page sections for each; room page reviews; host
application page shows past hosts' reviews; Admin > Problems and Admin > Reviews.
D-024 to D-026 (migrations 0023 payment options, 0024 account numbers): `src/modules/bookings/offline.ts`
(bank transfer, Centrepay, fee invoices), `rates.ts` (decrease-only rent/fee changes), `watch.ts`
(Admin > Payment watch), message screening in `src/modules/messaging/contact-details.ts`
(`screenMessage`), search map frame `/maps/rooms` (pins via `pinsFor` in modules/maps), account
numbers `users.account_number` (`src/modules/accounts`).
D-027 admin console redesign (no migration): grouped sidebar with work counts, quick search with
suggestions (`src/modules/admin/search.ts`, `/admin/search`), overview with attention queue, key
numbers and weekly charts (`src/modules/admin/analytics.ts`, `src/app/admin/bar-chart.tsx`).
D-028 auto-approval of rooms (migrations 0026-0027) and D-029 rate limits (migration 0025).
D-030 sign-in codes by app, text (Twilio) or email (migration 0028): `src/modules/auth/second-step.ts`,
`src/modules/sms`, Account > Sign-in security, sign-in screen `/sign-in/two-factor`.
D-031 CAPTCHA (Cloudflare Turnstile, optional env).
D-032 account management (`src/app/account/account-forms.tsx`, `src/modules/auth/account.ts`) and student photos (migration 0029).
D-033 branded email frame (`src/modules/email/layout.ts`, logo inline via Resend content_id).
D-034 account deletion requests (migration 0030, Admin > Deletion requests).
D-035 reminder emails + daily cron job (migration 0031, env CRON_SECRET).
D-036 text size + high contrast + browser bundle guard.
D-037 logo shimmer loading screen (`BrandLoader`).
Design pass: student home has the same journey timeline and number tiles as the host home (`src/components/app/journey.tsx`, `src/modules/students/journey.ts`).
D-038 error log (Admin > Errors, migration 0032) and nightly encrypted backup workflow (secret BACKUP_PASSPHRASE), guide docs/BACKUP_AND_RESTORE.md.
Hayden's 11 Dec list is complete. Draft privacy policy and terms for the lawyer (not legal advice, not published): https://claude.ai/artifact/EBtQRgaSiXuU18vYyXGf18
M25: student overview `/student` has a "What's next" panel (offer to sign, first rent to pay, current
stay and next rent, open applications). Phase 3 student side is code complete. Open items need
Hayden or a lawyer: agreement wording approval, bonds, refunds/cancellation policy, Stripe webhooks
(only if return + "check again" proves unreliable), going live with payments (licence question).

## Latest: 10 Dec 2026 evening (Stripe payouts live in test mode, dark mode)
- Stripe: new Connect platforms must use Accounts v2. Host accounts are created with
  `/v2/core/accounts` (Standard-like: full dashboard, Stripe collects fees and covers losses); onboarding
  links and status reads use v1 (`/v1/account_links`, `/v1/accounts/{id}`), which Stripe accepts for v2
  accounts (the v2 link endpoint rejected `configurations`). Stripe errors log code, field, request id
  and a PII-masked reason (`StripeError.logDetail`). Payout states: not_started, in_progress,
  reviewing (sent, Stripe checking), action_needed, ready. Hayden's Stripe is a sandbox named
  "StudyNest Pty Ltd sandbox"; the Stripe MCP connector only sees the LIVE account, don't use it.
- Dark mode + a11y: D-015. Use `bg-surface`, never `bg-white`, for cards.
- Proof of right to host: D-016, migration 0015 (`property_proofs`). Logic in
  `src/modules/hosts/property-proofs.ts`; host UI under the Permission to host step
  (`src/app/host/proofs/`); staff panel on the admin host page; staff-only file route
  `/api/host-proofs/[id]` with its own CSP in `next.config.ts` (PDF viewer). Recording an outcome
  deletes the file inside the same transaction. Server action body limit is now 5 MB.

## Last session: 10 Dec 2026 (milestones 3 to 6, Phase 1 complete)
- Milestone 6: CSP in `next.config.ts` (D-008), `tests/e2e/fixtures.ts` fails any browser test on a
  blocked resource or script error (import `test` from there, not from @playwright/test).
  `AUTH_IP_HEADER` / `AUTH_TRUSTED_PROXIES` in `src/lib/env.ts` feed Better Auth `advanced.ipAddress`.
  `.github/dependabot.yml` + `Security checks` workflow. AWS runbook in docs/DEPLOYMENT.md;
  Dockerfile has a `migrate` target for running migrations on the server.
- Private preview: https://studynest-ten-zeta.vercel.app (Vercel Hobby, Vercel Authentication on).
  Hayden is admin with an authenticator app.
- Milestone 5 admin area in `src/app/admin`; logic in `src/modules/admin/admin.ts` (all writes audited);
  server actions in `src/app/admin/actions.ts` (each calls `requireUser` with roles).
- No new tables in milestone 5, so no migration needed.

## Open decisions for Hayden
- Legal and privacy pages (privacy policy needed before collecting data publicly; get legal review).
- Town pages: real local detail for Wagga Wagga, Bathurst, Armidale, Albury.
- Publishing the fee publicly (pricing approval) at launch.
- Website wording review.

## Phase 2 (host side), agreed with Hayden 10 Dec 2026
Milestones 7 to 11 in docs/ROADMAP.md. Milestone 7 (host onboarding) code: `src/modules/hosts/`,
`src/app/host/`, `src/app/admin/hosts/`. Shared e2e helpers in `tests/e2e/helpers.ts`.
Email helpers that never throw: `src/modules/email/server.ts`. Decisions D-009 (photos) and
D-010 (Stripe Connect direct charges, test mode only).

Milestone 8 (listings): `src/modules/listings/`, `src/app/host/listings/`, `src/app/admin/listings/`;
room limit in `platform_settings`, changed in Admin > Fees and rates.

Milestone 9 (photos): `src/modules/photos/` (jpeg.ts strips metadata, store.ts = Vercel Blob or local
disk in dev/tests under `.data/photos`), route `src/app/api/listing-photos/[id]`.

Milestone 10 (payouts): `src/modules/payouts/` (stripe.ts = small fetch client, payouts.ts = DB logic),
`src/app/host/payouts/` (action creates the account, `start` route makes a Stripe link because CSP
`form-action 'self'` blocks posting straight to Stripe, `return` route re-checks status). No webhook yet:
status is re-read on return and via "Check status". Needs `STRIPE_SECRET_KEY` (test) in Vercel.

Milestone 11 (dashboard): numbers and next steps are a pure function in `src/modules/hosts/dashboard.ts`;
supply report SQL in `src/modules/admin/supply.ts`, page `/admin/supply`.

Milestone 12 (Stripe Identity): `src/modules/identity/` (stripe-identity.ts client + name/age rules,
identity.ts DB logic), `src/app/host/identity/` (action, start and return routes), staff view on the
admin host page. Shares `stripeCaller` in `src/modules/payouts/stripe.ts`.

Milestone 13 (messaging + design pass): `src/modules/messaging/` (contact-details.ts masking,
messaging.ts DB logic), `src/app/host/messages/`, `src/app/admin/messages/` (inbox, thread, reports),
shared shell in `src/components/app/` (AppShell, PageHeader, Panel, Icon, PageError). Host overview
timeline is `hostJourney()` in `src/modules/hosts/dashboard.ts`. Migration 0009 (run Migrate after merge).

Milestone 14 (listing workflows): `MATERIAL_FIELDS`, `changedFields`, `duplicateListing`,
`confirmListing`, `reconfirmState` in `src/modules/listings/listings.ts`. Migration 0010 (confirmed_at).

Milestone 15a (police checks, D-012): `src/modules/background-checks/`; gate in `assertPoliceChecks`
(listings.ts) on approve and resume; staff form on the admin host page. Migration 0011.

Milestone 15b (host photo): `src/modules/hosts/host-photo.ts`, `src/app/host/profile-photo/`,
`/api/host-photos/[hostId]`, staff controls on the admin host page. Migration 0012.
E2E tip: with cacheComponents, earlier pages stay mounted (hidden), so prefer labelled locators over
`input[type=file]`; wait for networkidle before using a client component right after `goto`.

Milestone 16 (maps, D-013): `src/modules/maps/` (geocoder, approximateArea, updateListingLocation),
frame route `src/app/maps/area`, `AreaMap` iframe component. Env GOOGLE_MAPS_SERVER_KEY and
NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY (Hayden sets them in Vercel). Migration 0013.

Milestone 17a (exports): `src/modules/exports/` (toCsv with formula-injection guard, personalDataExport),
routes `/host/listings-export` and `/account/my-data`.

Milestone 17b (money, D-014): `src/modules/ledger/` (append-only ledger, receipts, GST registration,
financial years, totals), host `/host/payments` (+ `documents/[id]`, `statement`, `statement/download`),
staff "Money" panel on the admin host page, GST setting on Fees and rates. Stripe client reads the
host's balance and payouts with the Stripe-Account header. Migration 0014 (note: a new enum value can't
be used in the same migration, so `gst_registered` has no seed row; "no row" means not registered).
Env BUSINESS_LEGAL_NAME / BUSINESS_ABN (optional). Vercel functions run in syd1 (vercel.json).
Gotcha: a restricted Stripe key (rk_test_) without Connect/Identity write permissions gives 403
more_permissions_required; use the standard sk_test_ secret key.

Gotcha: if a page errors straight after a merge, check Vercel logs for "relation ... does not exist":
Hayden hasn't run Migrate database yet.

## Next
Hayden asked (10 Dec 2026) to build out the whole host side before students: M14 listing workflows,
M15 background-check slot + host profile, M16 Google Maps (capped at free tier), M17 ledger, receipts,
exports (M14 done). Then plan Phase 3 (students). AWS launch follows docs/DEPLOYMENT.md when Hayden approves.

Local tip: CI's Postgres sorts text with a US-English locale (lower case first); the local cluster uses
C. To reproduce CI ordering, run DB tests against `studynest_icu_test` (ICU en-US). Never rely on
min()/max()/order by of text for anything users see without a fixed collation.
