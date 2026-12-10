# StudyNest — context for AI sessions

Managed student accommodation marketplace, independent launch across regional NSW in 2027.
Host-first supply. Founder: Hayden (non-technical; explain ops in plain English).

Read before working: `docs/SESSION_HANDOVER.md` (where we are), then only the doc you need.
Next.js in this repo is newer than most training data: see `AGENTS.md` and `node_modules/next/dist/docs/`.

## Rules
- No fake or non-functional UI. A button or form ships only when it works end to end.
- Money in integer cents, rates in basis points (`src/lib/money.ts`). Never floats.
- Commercial rules (fees, GST, pricing) come from versioned settings in the database. Never hardcode.
- Standard Postgres only, no vendor-specific features: the app moves from free hosting to AWS at launch.
- All config through `src/lib/env.ts`; never commit secrets.
- Founder approval needed for: pricing, new recurring spend, stack changes, brand, production deploys,
  irreversible data changes, legal/safeguarding/payment changes, sharing sensitive data.
- Record decisions in `docs/DECISIONS.md`; update `docs/SESSION_HANDOVER.md` at the end of each session.

## Commands
`pnpm dev` · `pnpm check` (lint + typecheck + unit tests) · `pnpm test:db` (needs TEST_DATABASE_URL, a *_test db) ·
`pnpm build` · `pnpm test:e2e` · `pnpm db:generate` / `pnpm db:migrate` (see docs/DATABASE_SCHEMA.md)

## Layout
`src/app` routes (public, student, host, admin route groups as they are built) ·
`src/modules/<domain>` business logic per domain · `src/lib` shared helpers ·
`db/migrations` versioned SQL · `tests/e2e` Playwright · `docs/` project docs
