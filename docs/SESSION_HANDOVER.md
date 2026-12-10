# Session handover

## Last session: 10 Dec 2026
Phase 1 milestones 1 and 2 complete (see ROADMAP.md).

- Milestone 1 CI passed on GitHub, including the browser test.
- Milestone 2: Drizzle schema and migrations (users, roles, profiles, append-only audit log,
  versioned commercial settings), settings lookup by date, 8 database tests against real Postgres
  (CI runs them with a Postgres service), and the "Migrate database" workflow.
- The hosted Neon database exists only once Hayden has created it and stored `DATABASE_URL` as a
  GitHub secret; then run the Migrate database workflow.

## Next
Milestone 3: authentication and authorisation with Better Auth (email + password, email
verification, MFA for staff and admin), server-side role checks. Needs an email sender for
verification emails (Resend free tier, needs DNS records on the domain).

## Open decisions for Hayden
- Brand assets (logo, colours, fonts) before milestone 4, or approve a neutral design.
