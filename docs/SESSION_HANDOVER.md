# Session handover

## Last session: 10 Dec 2026 (milestones 3, 4, 5)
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
Milestone 6: security and deployment foundations (Content-Security-Policy, dependency audit in CI,
trusted-proxy setting for rate limits, AWS runbook). Then Phase 2: host acquisition.
