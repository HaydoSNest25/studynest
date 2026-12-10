# Database schema

Source of truth: `src/db/schema.ts` plus migrations in `db/migrations` (never edit an applied one).

| Table | Purpose | Notes |
|---|---|---|
| `users` | Account | Better Auth compatible. Email unique case-insensitively, format checked. Status: active, suspended, closed. |
| `user_roles` | Roles per user | student, host, staff, admin. One person can hold several. Records who granted it. |
| `profiles` | Minimal personal details | Names and phone only. Sensitive data goes in separate tables later. |
| `audit_log` | Who did what, when | Append-only: a database trigger blocks UPDATE and DELETE. |
| `commercial_settings` | Fees and rates in basis points | Versioned by `effective_from`; append-only; value 0–10000; reason required. Seeded: management fee 1300 (13%), GST 1000 (10%). |

Reading a rate: `getCommercialSetting(db, key, at)` in `src/modules/settings` returns the value in
force at that moment, so past transactions keep the rate that applied then.

## Workflow
1. Edit `src/db/schema.ts`.
2. `pnpm db:generate` writes a new SQL migration. Review it.
3. Add a database test (`*.db.test.ts`), run `pnpm test:db` with `TEST_DATABASE_URL`.
4. After merge, apply to the hosted database: GitHub > Actions > **Migrate database** > Run workflow,
   type `migrate`. It uses the `DATABASE_URL` repository secret.
