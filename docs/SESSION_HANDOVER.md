# Session handover

## Last session: 10 Dec 2026 (milestone 3)
- Repo now lives at `HaydoSNest25/studynest`; CI green there. Neon connected via `DATABASE_URL`
  secret; first two migrations applied.
- Milestone 3 (logins) built: see ROADMAP.md and SECURITY.md. Pages: /sign-up, /sign-in,
  /sign-in/two-factor, /forgot-password, /reset-password, /email-confirmed, /account,
  /account/security. Server helpers: `requireUser()` in `src/modules/auth/server.ts` (use on every
  protected page and action). New "Grant role" workflow makes the first admin.
- Brand logo and teal palette applied to the login pages (D-006).

## After merging milestone 3
1. Run **Migrate database** (adds the login tables).
2. Email: Hayden is verifying `mail.studynest.au` in Resend (D-005). The API key goes into the hosting
   settings when previews are set up, never chat.
3. Previews (Vercel Hobby, private) need: DATABASE_URL, BETTER_AUTH_SECRET (new random value),
   BETTER_AUTH_URL, EMAIL_FROM, RESEND_API_KEY.
4. Hayden signs up, then runs **Grant role** with his email and `admin`, then sets up an authenticator app.

## Next
Milestone 4: design system and public website using the brand (D-006).
