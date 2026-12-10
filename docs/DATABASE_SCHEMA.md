# Database schema

Source of truth: `src/db/schema.ts` plus migrations in `db/migrations` (never edit an applied one).

| Table | Purpose | Notes |
|---|---|---|
| `users` | Account | Better Auth compatible. Email unique case-insensitively, format checked. Status: active, suspended, closed. `account_number` AC-1234567, one per person, made by the database (D-026). |
| `user_roles` | Roles per user | student, host, staff, admin. One person can hold several. Records who granted it. |
| `profiles` | Minimal personal details | Names and phone only. Sensitive data goes in separate tables later. |
| `audit_log` | Who did what, when | Append-only: a database trigger blocks UPDATE and DELETE. |
| `sessions` | Signed-in devices | Deleting a row signs that device out. Expire after 7 days. |
| `accounts` | How a user signs in | `credential` rows hold the scrypt password hash. |
| `verifications` | Email-link tokens | Password reset links; expire after 1 hour. |
| `two_factors` | Authenticator apps | Secret and backup codes encrypted with `BETTER_AUTH_SECRET`. |
| `rate_limits` | Attempt counters | Shared by all servers, so limits hold after scaling out. |
| `enquiries` | Contact-form messages | Topic, name, email, optional phone and town, message, status (new, in progress, closed). Max 3 per sender per hour, 30 site-wide per 10 minutes. |
| `host_profiles` | A host's onboarding answers and review status | Town, suburb, postcode, introduction; profile photo storage key with staff approval time and who approved; home type and household; permission to host; safety answers; status (draft, submitted, changes requested, approved, declined) with reviewer and note. Phone and legal name live in `profiles`. Exact street address is not collected yet. |
| `identity_checks` | Proof that staff SAW a host's photo ID | Method (video call, in person), document type, who checked, when, short note. No document numbers or images, by design. |
| `property_proofs` | Documents showing a host may offer rooms at their home (D-016) | Type (rates notice, title search, utility bill, bank statement, lease, landlord consent, owner authority), status (pending, accepted, rejected), private storage key ONLY while pending, sniffed content type, size, uploaded, who checked and when, short note, when the file was deleted. A check constraint makes "pending" and "file still stored" the same thing. |
| `campuses` | Places students study (milestone 18) | Institution, campus name, town, street address, map point from Google Geocoding, shown or hidden. Added by staff only. |
| `student_profiles` | A student's profile (milestone 18, D-017) | Access needs (D-019 list), introduction, 18+ confirmation time, study type, campus (or typed place), course, study dates, preferred town, weekly budget in cents, move-in date, stay length, types of place, must-haves (parking, own bathroom, furnished), smoking, pet, routine, home vibe, access needs, emergency contact. Name and phone live in `profiles`. |
| `saved_listings` | Rooms a student saved (milestone 19) | Student, room, when. Only live rooms can be saved; removed with either side. |
| `student_verifications` | Proof someone is a student (D-019) | Method (institution email code or document), status, the .edu.au address and a hash of the code (never the code), tries, document type, private file key until checked (then deleted), reviewer, note, verified and expiry dates (12 months). |
| `applications` | A student applying for a room (M21, D-020) | Room, student, linked conversation, status (submitted, shortlisted, declined, withdrawn, offered, accepted), move-in date, weeks, note (contact details masked), the weekly price when they applied, decline reason. One open application per student per room. |
| `income_documents` | Proof of income waiting for staff (D-020) | Type, private file key until checked (then deleted), size, uploaded/checked dates, who checked. Hosts never see these. |
| `affordability_assessments` | Staff affordability checks (D-020) | Verified weekly money in, savings, written family guarantee (all cents), the % rule in force, note, valid until (6 months), who did it. Append-only; newest in date wins. |
| `affordability_lines` | The working behind a check | Category (wages, Centrelink, scholarship, family support, other), optional description, amount, frequency, weekly equivalent. |
| `agreement_templates` | Which agreement wording version is in use (D-021) | Kind (lodger), version, status (draft_not_final or lawyer_approved), who approved and a note (e.g. law firm and date). The wording itself is in `src/modules/agreements/templates/`. |
| `agreements` | An offer and, once signed, the agreement (M22, D-021) | Application, room, host, student, template, draft flag, start/end dates, weekly rent, notice weeks, the full frozen text and its SHA-256, offered/expires (7 days)/closed times, status (offered, signed, declined, withdrawn, expired). |
| `agreement_signatures` | Electronic signatures (append-only) | Agreement, signer and role, typed full name, consent statement, SHA-256 of the text signed, IP address, browser, time. |
| `bookings` | A stay, made when the student signs (records kept) | Agreement, room, host, student, dates, weeks, weekly rent (only ever lowered), agreed lower fee (`fee_bps`), payment method (card, bank transfer, Centrepay), plan (upfront for 13 weeks or less, else weekly), STRA number for short stays, payer (student or organisation + name), pay-link token, status, notice given (by whom, when, original end), who cancelled. |
| `rent_charges` | Each amount owed on a booking | Booking, order, period, due date, amount, status, Stripe Checkout session, payment and fee once paid. |
| `reviews` | One review per side per stay (D-023) | Booking, author side, author, subject, room, rating 1-5, text, when it may show (both written or 14 days after), hidden by staff with reason. |
| `booking_issues` | Problems reported on a booking | Booking, who raised it, category (payment, condition, behaviour, safety, other), description, open or resolved with staff note. |
| `rate_changes` | Proposed lower rent or fee on a booking (D-024) | Booking, rent or fee, who proposed (host, student, staff), old and new value (new must be lower), from date, reason, status (proposed, accepted, declined, withdrawn). |
| `host_payment_details` | Host's bank and Centrepay details for direct payments | BSB, account name and number, Centrepay reference. Shown only to the host's booked students who chose that method. |
| `fee_invoices` | StudyNest's fee on rent paid outside Stripe | Host, booking, rent amount it's for, ledger fee entry (its number is the invoice number), amount, issued, due (14 days), paid or not. |
| `listings` | A host's room or place | Type (room in home, granny flat, self-contained), headline, description, private street address, suburb/town/postcode, student places, weekly price in cents, bills, features, dates, stay length, rules, NSW STRA registration number (`stra_number`, needed for stays of 13 weeks or less); status (draft, submitted, changes requested, approved, paused, rejected, archived) with reviewer and note; `confirmed_at` (last approval or host's yearly confirmation); `latitude`/`longitude` from Google Geocoding with the address line looked up and when (staff only; students get an approximate area). |
| `platform_settings` | Versioned operating rules (not money) | `max_student_rooms_per_host` (starts at 4). Append-only like `commercial_settings`. |
| `host_payout_accounts` | A host's own Stripe account for rent (milestone 10) | Stripe account id and the status flags Stripe reports. No bank or ID details. Test mode only: `livemode` must be false. |
| `host_identity_sessions` | A host's latest Stripe Identity check (milestone 12) | Stripe session id, status, and yes/no answers: name matches, 18 or over. No images, ID numbers or date of birth. Test mode only. |
| `conversations` | A message thread (milestone 13) | Kind: support (member and the team) or enquiry (student and host, about a listing). Status open or closed. |
| `messages` | One message | Sender, from-team flag, body (contact details masked in enquiries, `masked` flag set), hidden-by-staff time and who. Never deleted. |
| `conversation_reads` | Last message each person has read | One row per person per conversation; a null user means the StudyNest team. Drives unread counts. |
| `message_reports` | A member's report about a message | Reason, status (open, resolved), who resolved it. One report per person per message. |
| `host_background_checks` | Police checks for a host and the other adults in the home (milestone 15) | Name, host or other adult, provider (manual for now), status (requested, in progress, clear, needs review, withdrawn), certificate date, expiry (3 years), short note, who recorded it. Never the certificate or its number. Withdrawn rows are kept. |
| `ledger_entries` | Money between StudyNest and a host, one numbered receipt each (milestone 17b, D-014) | Kind (rent received, management fee, police check fee, its refund, correction), amount and GST in cents, date, how paid, document number SN-000001…, link to the fee a refund repays or the entry a correction cancels. Append-only (trigger); hosts can't be deleted while they have entries. |
| `listing_photos` | Photos of a listing | Storage key (file in private storage), size, width, height, order (first is the cover). |
| `commercial_settings` | Fees and rates in basis points | Versioned by `effective_from`; append-only; value 0–10000; reason required. Seeded: management fee 1300 (13%), GST 1000 (10%). |

Reading a rate: `getCommercialSetting(db, key, at)` in `src/modules/settings` returns the value in
force at that moment, so past transactions keep the rate that applied then.

## Workflow
1. Edit `src/db/schema.ts`.
2. `pnpm db:generate` writes a new SQL migration. Review it.
3. Add a database test (`*.db.test.ts`), run `pnpm test:db` with `TEST_DATABASE_URL`.
4. After merge, apply to the hosted database: GitHub > Actions > **Migrate database** > Run workflow,
   type `migrate`. It uses the `DATABASE_URL` repository secret.
