# Decision log

Newest first. Each entry: date, decision, who approved, why, cost.

## D-003 · 10 Dec 2026 · Development database
Neon free tier (plain Postgres, auto-wakes when idle; Supabase free pauses after a week and
needs a manual restart). Connection string lives only in the GitHub secret `DATABASE_URL`.
Migrations run from the "Migrate database" GitHub workflow. Moves to AWS RDS at launch.
Initial commercial settings seeded from the briefing: management fee 13%, GST 10%.

## D-002 · 10 Dec 2026 · Repository
Private GitHub repo `FarroutBR/studynest`, created by Hayden. `main` is the stable branch;
changes go through CI.

## D-001 · 10 Dec 2026 · Stack and hosting (approved by Hayden)
- Next.js + TypeScript modular monolith, PostgreSQL, Drizzle migrations, Better Auth,
  Vitest + Playwright + GitHub Actions. Web-first, no native app in Phase 1.
- Build stage at $0: Vercel Hobby for private previews (Hobby is non-commercial, so the public
  business site must not run on it), free Postgres tier, Resend free.
- Launch on AWS Sydney: Lightsail app server (Docker), RDS PostgreSQL with encryption at rest
  (Lightsail's cheapest DB bundle has no at-rest encryption, so rejected), SES, S3.
  Estimated US$27–34/month; confirm with the AWS pricing calculator before launch.
- Open the AWS account close to launch: the free plan's credits expire after 6 months and the
  account is suspended if not upgraded.
- Founder priority: as secure as possible, simple to operate with plain-English runbooks.
- Proposal doc: https://claude.ai/artifact/5xuvMAndhhv18rrnBfSSWK
