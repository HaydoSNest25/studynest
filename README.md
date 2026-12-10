# StudyNest

Managed student accommodation platform for regional NSW. Private repository.

## Run locally
Requires Node 22+ and pnpm (`corepack enable`).

```bash
pnpm install
cp .env.example .env.local   # fill in values when a milestone needs them
pnpm dev                     # http://localhost:3000
```

## Checks
```bash
pnpm check      # lint, type check, unit tests
pnpm build      # production build
pnpm test:e2e   # browser tests (run `pnpm exec playwright install chromium` once)
```

Docs live in `docs/`. Start with `docs/SESSION_HANDOVER.md`.
