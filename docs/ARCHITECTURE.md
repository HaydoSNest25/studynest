# Architecture

Approved 10 Dec 2026 (see DECISIONS.md, D-001).

## Shape
One Next.js (TypeScript) application: a modular monolith. Public website, student portal, host
portal and admin share one codebase, one design system and one database. No microservices.

Business logic lives in `src/modules/<domain>/` with clear interfaces; route handlers and pages
stay thin. Planned domains: identity, profiles, hosts, students, listings, search, applications,
matching, agreements, payments, compliance, wellbeing, incidents, support, messaging,
notifications, institutions, advertising, affiliates, reporting, settings, audit.

## Hosting path
| Stage | App | Database | Email | Files |
|---|---|---|---|---|
| Build (now) | Vercel Hobby, private previews only | Free hosted Postgres | Resend free | not needed yet |
| Launch | AWS Lightsail, Docker (`Dockerfile`), Sydney | AWS RDS PostgreSQL, encrypted, automated backups, Sydney | AWS SES | AWS S3 private buckets |

Portability rules: standard Postgres only; auth (Better Auth) stores users and sessions in our own
database; email (`src/modules/email`) and file storage sit behind small adapters.

## Planned libraries
Drizzle ORM + SQL migrations (milestone 2) · Better Auth (milestone 3) · Zod validation ·
Tailwind CSS · Vitest · Playwright.
