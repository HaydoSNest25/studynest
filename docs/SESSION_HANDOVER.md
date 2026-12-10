# Session handover

## Last session: 10 Dec 2026 (milestones 3 to 6, Phase 1 complete)
- Milestone 6: CSP in `next.config.ts` (D-008), `tests/e2e/fixtures.ts` fails any browser test on a
  blocked resource or script error (import `test` from there, not from @playwright/test).
  `AUTH_IP_HEADER` / `AUTH_TRUSTED_PROXIES` in `src/lib/env.ts` feed Better Auth `advanced.ipAddress`.
  `.github/dependabot.yml` + `Security checks` workflow. AWS runbook in docs/DEPLOYMENT.md;
  Dockerfile has a `migrate` target for running migrations on the server.
- Private preview: https://studynest-ten-zeta.vercel.app (Vercel Hobby, Vercel Authentication on).
  Hayden is admin with an authenticator app.
- Milestone 5 admin area in `src/app/admin`; logic in `src/modules/admin/admin.ts` (all writes audited);
  server actions in `src/app/admin/actions.ts` (each calls `requireUser` with roles).
- No new tables in milestone 5, so no migration needed.

## Open decisions for Hayden
- Legal and privacy pages (privacy policy needed before collecting data publicly; get legal review).
- Town pages: real local detail for Wagga Wagga, Bathurst, Armidale, Albury.
- Publishing the fee publicly (pricing approval) at launch.
- Website wording review.

## Next
Phase 2: host acquisition (plan it with Hayden first). AWS launch follows docs/DEPLOYMENT.md
when Hayden approves.
