# Testing

- Unit tests: Vitest, next to the code (`*.test.ts`). `pnpm test`.
- End-to-end: Playwright in `tests/e2e`, run against a production build. `pnpm test:e2e`.
- CI (`.github/workflows/ci.yml`) runs lint, type check, unit tests, build and e2e on every push
  and pull request.
- Test failure cases, not just the happy path. Money logic must prove amounts always reconcile.
