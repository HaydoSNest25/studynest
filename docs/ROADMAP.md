# Roadmap

Status key: done · in progress · next · later

## Phase 1: Foundation
1. done — Scaffold: Next.js app, CI, lint, type check, unit + e2e test harness, core docs,
   security headers, health check, Dockerfile, money helpers (integer cents).
2. done — Database foundation: Postgres + Drizzle migrations; users, roles, profiles, audit log,
   versioned commercial settings (management fee as effective-dated basis points).
3. done — Authentication and authorisation: Better Auth (email + password, email confirmation,
   password reset, authenticator app with backup codes), student/host chosen at sign-up, staff/admin
   granted by the Grant role workflow, staff/admin forced to use an authenticator app, server-side
   role checks, database rate limits, audit log of sign-ins and role changes.
4. done — Design system and public website: Home, Become a host (with earnings calculator using the
   stored fee), For students, How it works, FAQ, Contact (saved to the database, emailed to the team),
   sitemap/robots, hidden from search engines until launch. Still to come: legal and privacy pages
   (need legal review), town pages (need local detail), pricing page, accommodation search.
5. done — Basic administration (/admin): overview, enquiries inbox with statuses, users (search, roles,
   suspend/reactivate), fees and rates (history, schedule future changes with a reason, no backdating),
   activity log. Staff: enquiries only. Admin: everything. Authenticator app required.
6. done — Security and deployment foundations: Content-Security-Policy (checked by every browser
   test), login rate limits that work behind Vercel and the AWS proxy, weekly dependency security
   checks and Dependabot updates, AWS launch runbook (docs/DEPLOYMENT.md). Phase 1 complete.

## Phase 2: Host side (started 10 Dec 2026)
7. done — Host onboarding: four saved sections (about you, home and household, permission to
   host, safety), send for review, staff record a photo-ID check (never a copy) and approve, ask for
   changes or decline; host emailed the decision; team emailed about new hosts.
8. done — Room listings: room in host's home, granny flat or self-contained; price, bills, furnishing,
   facilities, dates, stay length, house rules, accessibility; suburb shown, never the address;
   admin approval; approved hosts can pause, edit (goes back to review) or remove; cap of 4 student
   places per host (admin can change it in Fees and rates); estimated weekly payout from the stored fee.
9. done — Listing photos: up to 12 per listing, shrunk and re-saved as JPEG in the browser, checked
   and stripped of location data on the server, kept in a private Vercel Blob store (S3 at launch,
   D-009) and only shown through an access-checked route. At least one photo to send for review.
10. done — Host payout setup: approved hosts connect their own Stripe account through Stripe's hosted
   onboarding (TEST MODE ONLY until legal advice, D-010); status shown to the host and to staff.
11. done — Host dashboard: places live, rooms waiting for review, estimated weekly payout from the stored
   fee, changes-requested alerts, next-steps checklist; onboarding sections have Save and continue / Save
   and exit with a step indicator. Admin "Supply by town" report (hosts and live places per town, median
   weekly price) and new Overview tiles.
12. done — Host photo ID with Stripe Identity (document + selfie; first 50 free, then A$2 each, approved by
   Hayden 10 Dec 2026). We keep only yes/no results (passed, name matches the account, 18 or over);
   a pass counts as the ID check for approval. Mismatches fall back to a staff video call.
13. done — Messaging and signed-in design pass. Hosts message the StudyNest team (staff inbox with
   Open / Needs a reply / Closed, reply as team, close and reopen). Email alerts say there's a new message
   and link to it, never quoting it. Contact details (phones, emails, links, handles) are masked in
   student-host enquiries before a booking; support threads aren't masked. Anyone can report a message;
   staff hide it (kept on record) or dismiss. Max 30 messages an hour per person. Every signed-in page
   now shares one header, menu (with unread badge), footer and friendly error page; host overview has a
   progress timeline with the next step spelled out; account page redesigned.
14. done — Listing workflows. Price, dates and features on a live listing update straight away (logged);
   changes to what or where the place is, number of places, or free text go back to review. Duplicate a
   listing as a new draft (no photos). Yearly check: hosts confirm each live listing every 365 days
   (warned 30 days ahead; staff see "overdue"). Public search will hide overdue listings (Phase 3).
15a. done — Police checks (D-012): staff record a check per adult (outcome and dates only, 3-year
   validity); rooms can't be approved or resumed until the household is clear; host sees status and a
   timeline step. Provider integration slot ready (interface only) pending Hayden's provider choice.
15b. done — Host profile: photo of the host (private storage, location data stripped, staff approve
   each new photo), "how students will see you" preview with first name, area, intro and ID/police
   badges. Staff queue "Photos to check".
16. done — Google Maps (D-013): addresses looked up on save (server-side, once per change); hosts see
   the area students will see; staff see the exact point and the area. Switches on when Hayden adds the
   two keys. Address autocomplete is a later polish.
17a. done — Exports: hosts download their listings as CSV (spreadsheet-safe); everyone can "Download my
   data" (JSON, Australian Privacy Principle 12) from their account.
17b. done — Money (D-014): append-only ledger with numbered receipts, police check fee and refund
   recorded by staff, GST registration setting (receipts until registered, tax invoices after), host
   Payments page (Stripe status, live balance and payouts, receipts, financial-year statements as
   print/PDF and CSV). Phase 3 adds rent and management-fee entries from bookings to the same ledger.
Host side is complete for Phase 2.
Not in Phase 2: charging rent (needs bookings, Phase 3), host agreement (needs lawyer-reviewed
wording), phone verification by SMS (paid), under-18 placements.

## Later phases (from the founder briefing, s30)
3 Student acquisition ·
4 Accommodation management incl. payments (legal structure first) · 5 Safety and operations ·
6 Commercial diversification · 7 Institutional · 8 National expansion
