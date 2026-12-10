# Session handover

## Last session: 10 Dec 2026 (milestones 3 and 4)
- Logins live on the private preview: https://studynest-ten-zeta.vercel.app (Vercel Hobby, Vercel
  Authentication on). Hayden is admin.
- Milestone 4: public site pages in `src/app/(site)`, building blocks in `src/components/ui.tsx`,
  calculator logic in `src/modules/host-earnings`, contact enquiries in `src/modules/enquiries`.
- Copy is a first draft for Hayden to review. All claims are written as how StudyNest will work
  at launch; nothing promises income.

## After merging milestone 4
1. Run **Migrate database** (adds the `enquiries` table).
2. In Vercel add `CONTACT_NOTIFY_EMAIL` (where enquiry alerts go), then redeploy.
3. Leave `SITE_INDEXABLE` unset until public launch.

## Open decisions for Hayden
- Legal and privacy pages (privacy policy needed before collecting data publicly; get legal review).
- Town pages: real local detail for Wagga Wagga, Bathurst, Armidale, Albury.
- Publishing the fee publicly (pricing approval) at launch.

## Next
Milestone 5: basic administration (users, enquiries inbox, commercial settings with audit trail).
