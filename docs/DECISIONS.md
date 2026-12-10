# Decision log

Newest first. Each entry: date, decision, who approved, why, cost.

## D-008 · 10 Dec 2026 · Content-Security-Policy without nonces
Strict `script-src 'self'` was tried and blocks the site: Next.js streams page data as inline
scripts. Per-request nonces would fix that but force every page to render on demand (no static
pages; Next.js says Partial Prerendering is incompatible with nonces), and its experimental SRI
covers only script files, not the inline ones. Chosen: allow inline scripts, block every other
website's scripts, `eval`, plugins and framing. Risk is low because React escapes all
user-written text and we never render user-supplied HTML. Revisit when Next.js supports hashes
for its inline scripts. Cost $0.

## D-007 · 10 Dec 2026 · Management fee includes GST
Hayden confirmed the 13% management fee is GST-inclusive. The calculator labels it "13%, incl. GST"
(`FEE_GST_TREATMENT` in `src/modules/host-earnings/fee-rates.ts`). Showing the fee publicly still
needs his go-ahead at launch (pricing approval).

## D-006 · 10 Dec 2026 · Brand starting point
Hayden supplied the logo (teal circle with house, open book and nest) and a teal colour, not final.
Logo teal #027D8E (sampled from the vector PDF) is `brand-600`; a 50–900 palette is in
`src/app/globals.css`, so swapping colours is a one-file change. Fonts: Plus Jakarta Sans (headings)
and Inter (text), free, self-hosted by Next.js. Logo files: `public/brand/`.

## D-005 · 10 Dec 2026 · Email sender
Resend free plan (no card), domain `mail.studynest.au`, sender `no-reply@mail.studynest.au`.
Called over plain HTTPS in `src/modules/email/send-email.ts`; swap to AWS SES at launch there.
Without a key, emails print to the terminal, allowed only on localhost. Cost $0.

## D-004 · 10 Dec 2026 · Repository moved, Neon connected
Code moved to `HaydoSNest25/studynest` (Hayden's new account). Neon is connected by the
`DATABASE_URL` GitHub secret (Hayden chose this over giving Claude a Neon account key).
Migrations applied 10 Dec 2026.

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
