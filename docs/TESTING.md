# Testing

- Unit tests: Vitest, next to the code (`*.test.ts`). `pnpm test`.
- End-to-end: Playwright in `tests/e2e`, run against a production build. `pnpm test:e2e`.
- CI (`.github/workflows/ci.yml`) runs lint, type check, unit tests, build and e2e on every push
  and pull request.
- Test failure cases, not just the happy path. Money logic must prove amounts always reconcile.
- Database tests (`*.db.test.ts`, `pnpm test:db`) run login rules against real Postgres: sign-up roles,
  email confirmation, wrong passwords, suspension, password reset, authenticator codes, audit records.
- Browser tests (`tests/e2e/auth.spec.ts`) walk the real pages: sign-up, confirm, sign in, turn on an
  authenticator app, sign in with a code, staff forced to set one up, rate limiting. CI gives them their
  own `studynest_e2e` database. Each test uses its own visitor address so rate limits don't collide.
- Site browser tests (`tests/e2e/site.spec.ts`): menu and mobile menu, calculator against the briefing
  example using the stored fee, contact form errors and saving.
- Admin browser tests (`tests/e2e/admin.spec.ts`): students blocked, admin forced to set up an authenticator,
  then closes an enquiry and views fees and the activity log. Admin rules have database tests too.
