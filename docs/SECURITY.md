# Security

## In place (milestone 1)
- Security headers on every response: nosniff, frame denial, referrer policy, permissions policy,
  HSTS (no preload yet: preloading is hard to reverse, decide at launch). `X-Powered-By` removed.
- Environment variables validated at startup; error messages name the variable, never its value.
- Secrets never committed (`.env*` ignored, `.env.example` documents names only).
- Docker image runs as a non-root user.
- CI runs with read-only repository permissions.

## In place (milestone 3: logins)
- Better Auth, data in our own database. Passwords: 12–128 characters, hashed with scrypt.
- Email must be confirmed before first sign-in. Links expire after 1 hour.
- Sign-up never reveals whether an email already has an account (the owner gets an email instead);
  the forgot-password page shows the same message either way.
- Authenticator app (TOTP) with 10 one-time backup codes, stored encrypted. Staff and admin cannot
  use any protected page until it is on. Account lockout after 10 wrong codes.
- Staff and admin can't be chosen at sign-up; only the "Grant role" workflow (Hayden's GitHub)
  grants them, with an audit record.
- Sessions: httpOnly cookies, `Secure` on https, 7-day expiry, checked against the database on every
  request (no cached sessions), so suspending an account or "sign out on all devices" is immediate.
  Password reset signs out every device.
- Rate limits stored in the database: sign-in and sign-up 5 a minute, reset and confirmation emails
  3 per 5 minutes, authenticator codes 5 a minute, per visitor address.
- Audit log: account created, sign-ins, role changes, authenticator on/off, password resets.
- Better Auth telemetry is turned off.
- Visitor address for rate limits: see "Rate limits behind a proxy" below (milestone 6).

## In place (milestone 5: admin)
- /admin needs staff or admin and an authenticator app; every page and every action re-checks the role on
  the server. Staff see enquiries only; users, fees and the activity log are admin-only.
- Admins can't suspend themselves, remove their own admin role, or remove the last admin.
- Suspending an account deletes all its sessions at once.
- Every admin change writes an audit entry in the same database transaction.

## In place (milestone 6: hardening)
- **Content-Security-Policy** on every response (`next.config.ts`): scripts, styles, fonts, images
  and data load only from our own site; no plugins (`object-src 'none'`); no framing by other sites;
  forms post only to us; `<base>` can't be hijacked; http upgraded to https. Inline scripts are
  allowed because Next.js streams page data inline and nonces would switch off static rendering
  (D-008); `eval` is blocked in production. Every browser test fails if the page hits a blocked
  resource or a script error (`tests/e2e/fixtures.ts`), so a change that breaks the policy is caught.
- **Rate limits behind a proxy.** Better Auth reads the visitor's address from `AUTH_IP_HEADER`
  (default `x-forwarded-for`). It trusts that header only when it holds a single address, or, when
  `AUTH_TRUSTED_PROXIES` lists our own proxies, the address just before them. A visitor can't dodge
  the limit by adding fake addresses (tested in `src/modules/auth/rate-limit.db.test.ts`).
  Vercel and Caddy (the AWS plan) both overwrite the header with the real address, so the defaults
  are right; a load balancer in front would need `AUTH_TRUSTED_PROXIES`. If the address can't be
  determined, all such visitors share one bucket (safe, but stricter) and the server logs a warning.
- **Dependency checks.** `Security checks` workflow runs `pnpm audit --prod --audit-level high` on
  every pull request, on `main` and every Monday morning. Dependabot opens weekly update pull
  requests (grouped minor/patch) for packages and GitHub Actions; merge them when CI is green.
  Known and accepted: a moderate esbuild advisory reachable only through drizzle-kit's dev tooling,
  never in the running site.
- Contact form: honeypot field plus per-email and global limits stored in the database.

## In place (milestone 7: host onboarding)
- Photo ID is checked by a person on a video call or in person; the database records only that it was
  seen (method, type, who, when). There is nowhere to store a copy or ID number, and a note that looks
  like an ID number is refused. Staff can't check or approve themselves.
- Answers are frozen while under review, so staff approve exactly what the host sent.
- Every submit, ID check and decision is audited in the same transaction.
- A host's phone number is visible only to staff; the street address is not collected yet.

## In place (milestone 8: listings)
- A listing's street address is stored for staff and (later) an agreed student only; it is never on a
  public page, and a description that repeats it is refused.
- Hosts only ever load their own listings (every query filters by the signed-in host). Editing an approved
  listing sends it back to review, so students only see checked details. Staff can't review their own.
- The per-host room limit is checked on create, save and submit inside the same transaction.

## In place (milestone 9: photos)
- Photos live in a private store and are only sent by `/api/listing-photos/[id]`, which checks the viewer
  is the listing's host or staff/admin with an authenticator app. Never cached by shared caches.
- Only real JPEGs are accepted (checked byte by byte, not by file name). Location (GPS) and other hidden
  metadata are removed on the server even though the browser already re-saves the photo.
- 1.5 MB per photo, 12 per listing, at least 400 px a side; server action body limit 2 MB.

## In place (milestone 10: host payouts, test mode)
- StudyNest stores only the host's Stripe account id and status flags. Identity and bank details are
  entered on Stripe's own pages; we never see them.
- Test mode only: live keys are refused by the settings check and the client, and the database refuses
  a live account row.
- Stripe errors are logged by status and code only (Stripe's messages can contain personal details).
  Onboarding links are accepted only if they point at `https://connect.stripe.com/`.
- Creating the account is a form post (protected against cross-site requests); one account per host,
  enforced by the table key and a Stripe idempotency key.

## In place (milestone 12: photo ID with Stripe Identity)
- The host photographs their ID and takes a live selfie on Stripe's page. StudyNest reads the name and
  date of birth once to compare with the account, then keeps only yes/no answers (passed, name matches,
  18 or over). ID images, numbers and the date of birth stay with Stripe. Privacy policy must say so.
- Only a pass with a matching name and adult age counts as the ID check; anything else goes to staff.
- Sessions are created only by a form post, so a link can't trigger a paid check. Test mode enforced as
  for payouts (key check, client check, database check).

## In place (milestone 13: messaging)
- Members only see conversations they're part of; staff see support threads and reported messages,
  not private student-host enquiries.
- Before a booking, phone numbers, emails (including "at"/"dot" spellings), links and social handles are
  masked in enquiries, so people can't take contact and payment off the platform.
- Email alerts never quote the message. Max 30 messages per person per hour.
- Reports go to staff; hiding a message keeps it on record. Every staff decision is in the audit log.
- Signed-in pages show a friendly error with a reference code instead of the raw error.

## In place (milestone 15a: police checks)
- Rooms can't go live until every adult in the home has a current clear check (D-012), enforced in the
  listing module, not just the page. Only staff record checks, never their own.
- Only the outcome, certificate date and expiry are kept; no copies, numbers or offence details.

## In place (milestone 15b: host profile photo)
- Same handling as listing photos (real JPEG check, location data stripped, private storage, served only
  through a checked route to the host and staff). Each new photo needs staff approval before students
  will see it; rejected photos are deleted.

## In place (milestone 16: maps)
- Google's looser content policy applies only inside the /maps/area frame, which needs a signed-in user
  and shows only the circles a page asks for. Every other page keeps the strict policy.
- Exact coordinates are staff-only; hosts and (later) students see a ~1 km grid area.
- Server key is Geocoding-only; browser key is limited to our site; daily quotas cap usage at the free tier.

## In place (milestone 17a: exports)
- Exports are served only to the signed-in owner, never cached (no-store). CSV cells that look like
  formulas are prefixed so spreadsheets show them as text. "Download my data" leaves out security
  internals (sessions, password hashes, authenticator secrets, audit log) and storage keys.

## Planned
- Launch: database encryption at rest (RDS), automated backups with a tested restore, TLS everywhere,
  least-privilege AWS IAM, uptime monitoring.
- Sensitive records (identity documents, wellbeing, incidents) kept in separate, access-controlled
  tables and private storage; collect only what is needed.
