# Security

## In place (milestone 1)
- Security headers on every response: nosniff, frame denial, referrer policy, permissions policy,
  HSTS (no preload yet: preloading is hard to reverse, decide at launch). `X-Powered-By` removed.
- Environment variables validated at startup; error messages name the variable, never its value.
- Secrets never committed (`.env*` ignored, `.env.example` documents names only).
- Docker image runs as a non-root user.
- CI runs with read-only repository permissions.

## Planned
- Milestone 3: hashed passwords via Better Auth, secure session cookies, MFA for staff, role checks
  on the server for every protected action.
- Milestone 6: Content-Security-Policy, rate limiting on auth and forms, dependency audit in CI.
- Launch: database encryption at rest (RDS), automated backups with a tested restore, TLS everywhere,
  least-privilege AWS IAM, uptime monitoring.
- Sensitive records (identity documents, wellbeing, incidents) kept in separate, access-controlled
  tables and private storage; collect only what is needed.
