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
- **Deployment must set the trusted proxy** (`advanced.ipAddress` in `src/modules/auth/auth.ts`)
  for the AWS load balancer, otherwise every visitor shares one rate-limit bucket. Milestone 6.

## In place (milestone 5: admin)
- /admin needs staff or admin and an authenticator app; every page and every action re-checks the role on
  the server. Staff see enquiries only; users, fees and the activity log are admin-only.
- Admins can't suspend themselves, remove their own admin role, or remove the last admin.
- Suspending an account deletes all its sessions at once.
- Every admin change writes an audit entry in the same database transaction.

## Planned
- Milestone 6: Content-Security-Policy, rate limiting on auth and forms, dependency audit in CI.
- Launch: database encryption at rest (RDS), automated backups with a tested restore, TLS everywhere,
  least-privilege AWS IAM, uptime monitoring.
- Sensitive records (identity documents, wellbeing, incidents) kept in separate, access-controlled
  tables and private storage; collect only what is needed.
