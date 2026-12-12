# Decision log

Newest first. Each entry: date, decision, who approved, why, cost.

## D-079 · 12 Dec 2026 · Public pre-launch site on studynest.au (Hayden asked; go-live needs his yes)
Hayden wants the home page and info pages public now, with no sign-in for hosts or students. A setting,
`PUBLIC_SITE_HOSTS` (e.g. `studynest.au,www.studynest.au`), turns it on. On those domains a proxy (`src/proxy.ts`)
serves only the marketing pages (home, about, students, hosts, how it works, FAQ, contact, support, careers,
cookies); sign-in, sign-up, room search and every signed-in area go to the home page, and API routes other than
health, page views, cron and signed webhooks answer 404. Calls to action read "Register Your Interest" and go to
the contact form (Admin > Enquiries + email). The team keeps working on the private Vercel address, which stays
behind Vercel Authentication ("Standard Protection" opens only the custom domain). Pages read the setting at build
time, so change it and redeploy. Search-engine addresses use the public domain. Unset the setting at full launch.
Staged opening (Hayden, 12 Dec: accounts early January 2027, full app early to mid January): two more switches,
both off by default. `PUBLIC_SIGNUPS=on` also opens /sign-up, /email-confirmed and their two auth APIs, and calls
to action become "Create a Free Account"; sign-in, password reset and the app stay closed. `PUBLIC_LOGIN=on` opens
everything. Until login opens, the proxy drops login cookies on the public domain, so nobody is signed in there
and server actions refuse; this is enforced on the server, not just by hidden buttons. Because confirmation links
use BETTER_AUTH_URL and the vercel.app address is private, opening sign-ups means BETTER_AUTH_URL=https://studynest.au,
with `AUTH_EXTRA_ORIGINS` listing the vercel.app address so the team can still sign in there.
Why not a separate landing project: same code, one deploy, enquiries go straight to Admin. Cost: Hobby is
non-commercial (D-001), so the public site needs Vercel Pro (US$20/month, includes US$20 usage) until the AWS move.

## D-078 · 12 Dec 2026 · Own photo in the account menu; team photos in chat (Hayden asked)
The account menu shows the person's own photo (team photo for staff, else host photo, else student photo) instead of
initials. Each photo keeps its existing rule: a student's photo is seen by them and the team, and by a host only once
they have a booking; a host's by them and the team. Staff can add a work photo (Account > Team Photo, table
staff_photos, migration 0052); members see it beside that team member's chat replies and in the chat header.
Also (Hayden, 12 Dec): public wording says StudyNest provides the agreement TEMPLATE (the agreement is between host and
student), facilitates the safe transfer of rent from student to host (never "collects rent"), and doesn't suggest
students to hosts: students find and apply, hosts choose. Title Case on headings site-wide.

## D-077 · 12 Dec 2026 · Own translation layer removed (Hayden)
Browsers (Chrome, Edge, Safari) already translate pages, so StudyNest's language picker, /api/translate, the Google
Cloud Translation cache (migration 0051 drops translations and translation_usage) and the GOOGLE_TRANSLATE settings are
gone. Replaces D-061 and D-074. Kept: translate="no" on names, messages, bank details, agreements and money documents,
which browsers' built-in translation also respects. Greeting is always "G'day". No cost.

## D-076 · 12 Dec 2026 · Police checks online with National Crime Check (Hayden approved NCC 10 Dec)
Hosts press Start My Police Check; we create the check through NCC's API (key + secret, Basic auth) and send them
to NCC's own form, where NCC checks their ID. NCC tells us progress by webhook (/api/webhooks/ncc, our own
Authorization header token). When NCC says the result is ready, staff read it in NCC's dashboard and record only the
outcome and date (Admin > Hosts); we never store the certificate, its number or the person's details from NCC.
Off until NCC_API_KEY, NCC_API_SECRET and NCC_WEBHOOK_TOKEN are set (test-mode key first). Manual recording stays.
NCC's public docs don't list status words, so the webhook maps them loosely (complete/ready = result ready); confirm
with a test-mode check and tighten. Cost: NCC per-check price (business quote), host's fee recorded as before.

## D-075 · 12 Dec 2026 · Granny flat tenancies, bonds and organisation occupancy agreements (Hayden asked)
Agreement kind follows the place: room in the home = lodger; granny flat or self-contained = residential tenancy;
boarding house or student residence = occupancy. All three wordings are DRAFT until a lawyer approves each in Admin >
Agreements. The tenancy draft names the state's standard form and says its terms apply; the lawyer must say whether
the full prescribed form has to be reproduced. Tenancies and occupancy agreements are always paid weekly (never more
than 2 weeks ahead). Hosts must confirm they give the state's new-tenant information and a condition report.
Bonds: up to 4 weeks' rent (tenancy) or 2 weeks (occupancy deposit). StudyNest NEVER holds a bond: the student pays the
state's bond authority directly or pays the host, who must lodge it (we record the date, remind the host 2 days before
our lodge-by date, and show staff late ones); NT hosts and most boarding houses hold the deposit themselves (QLD and
VIC lodge them). Rules per state in src/lib/tenancy-rules.ts (checked 12 Dec 2026, confirm with the lawyer).
Organisations can paste their own resident terms (Host > Agreement Terms), versioned and frozen into each agreement.
Open for the lawyer: prescribed forms, whether the cancellation policy (D-072) can apply to tenancies, fee-free rent
payment rules for tenancies.

## D-074 · 12 Dec 2026 · Language picker on signed-in pages (Hayden asked)
Signed-in pages (student, host, account, bookings) get the same language picker as the public site, using the same
cached Google Cloud Translation path and monthly cap (D-061). Nothing personal is sent to Google: names, message
bodies and subjects, inbox previews, reviews, notes, bank details, emails and typed signatures are marked
translate="no". Agreements, receipts, tax invoices, statements and reference letters stay in English (the English
version is the one that applies) with a note saying so. The admin console stays English. No new cost, no migration.

## D-073 · 12 Dec 2026 · Live chat upgrades (Hayden asked)
Members see "You're talking with <first name> from StudyNest", typing dots both ways, and a notice when that team
member has left (no chat open for 2 minutes). Staff get a nudge that returns while a member has waited 3+ minutes,
quick replies, and see ratings. Members can End Chat (emailed copy) and rate it Helpful or Not Helpful. Presence rows
(conversation_presence) are pruned daily. The tab title shows "(1) New message" while the page is in the background.

## D-072 · 12 Dec 2026 · Cancellation and refund policy and buttons (Hayden approved the draft; lawyer to review)
Policy doc: https://claude.ai/artifact/R2mqihXvVPDG1KPC76YaHK. Student cancels before move-in: full refund within 48
hours of booking if move-in is 14+ days away; 28+ days out the host keeps the lower of 10% or one week; 7-27 days one
week; under 7 days two weeks; never more than was paid. Host cancels: full refund, host's live rooms pause for a staff
check. Short stays paid up front: notice refunds every full unused week. Staff refund any amount with a reason; over
$500 needs a second Finance team member. StudyNest's fee is refunded in proportion (Stripe refund_application_fee).
Bank transfer and Centrepay: the host pays back and marks it paid; an unpaid fee invoice fully covered is cancelled.
Every window and amount is a versioned platform setting. Ledger kinds rent_refunded and management_fee_refunded.
TEST MODE ONLY.

## D-071 · 12 Dec 2026 · Room cap per state for private hosts (Hayden, card)
Each state has its own "max student rooms per host" setting, picked by the host's postcode: NSW 4 (boarding house
threshold), VIC 3 (rooming house at 4 residents), SA 1 (2+ rooms can be a supported residential facility), others 4.
All editable in Fees and rates with a reason, versioned like every other setting. Staff can still set a
host's own limit (organisations, after checking their registration).
Source: other-states research doc (not legal advice; lawyer to confirm).

## D-070 · 12 Dec 2026 · Card or direct debit only when StudyNest has to bill the host (Hayden, changes D-064)
Hosts paid through the Stripe flow never need a payment method on file: our fee comes out of the rent on the way.
A card or BECS direct debit is required only (a) before a host can offer bank transfer or Centrepay (we then invoice
the fee and auto-charge it) and (b) before buying Featured weeks. Sending a room for review no longer needs one.

## D-069 · 12 Dec 2026 · Live support chat (Hayden asked)
Signed-in students and hosts chat with the team from the "Message us" button, in a support conversation that also
shows in Messages. Staff with the Messages job count as online while the admin area is open (heartbeat every minute,
3-minute window); a pop-up tells them when a chat is waiting. When nobody is online, the team inbox is emailed and the
member gets the reply by email as before. Visitors who aren't signed in still use the message form. No new cost.

## D-068 · 12 Dec 2026 · Student photo ID before the first application (Hayden, card + follow-up)
Stripe Identity (document + selfie), test mode, paid by StudyNest (about A$2 each). It runs once, the first time a
student applies, not at sign-up, so browsers cost nothing. Same rules as hosts: we keep pass/fail only; a name
mismatch on a real adult ID is confirmed by staff.

## D-067 · 12 Dec 2026 · Host identity: people use Stripe Identity, organisations use documents (Hayden asked)
People hosting in their own name must pass Stripe Identity before approval; staff can only add a manual check after
Stripe verified an adult ID whose name didn't match. Organisations (boarding houses, providers, universities, others)
skip personal photo ID and give their ABN (check digits, then staff check ABN Lookup) plus: proof of the organisation
(ASIC/ABN record, licence or registration), a signed letter authorising the account holder, and proof it may let the
rooms. Files are deleted after the check, as in D-016.

## D-066 · 12 Dec 2026 · Our own privacy-friendly analytics (Hayden asked)
No cookies, no third-party script. A page view keeps the page with ids blanked, the referring site, a coarse device
type, language, and a visitor code that is an HMAC of day + IP + browser (changes daily, IP never stored, never tied
to an account). Do Not Track and Global Privacy Control are honoured. Kept 400 days. Admin > Analytics shows visits,
pages, sources and student/host funnels. Free; Postgres only.

## D-065 · 12 Dec 2026 · Uptime alerts through GitHub Actions (Hayden asked)
A scheduled workflow checks /api/health?check=db every 10 minutes (3 tries). On failure it opens a "site-down" issue,
which GitHub emails to the owner; it comments and closes it when the site is back. Needs the UPTIME_URL repository
variable. Free, no new service. GitHub can delay scheduled runs by a few minutes at busy times.

## D-064 · 12 Dec 2026 · Card or direct debit on file for every host (Hayden asked)
- Hayden (12 Dec, 10:55am): hosts must keep at least one card on file, held by Stripe, and StudyNest
  direct-debits its fees and charges from it.
- Stripe Customer on StudyNest's own account; host adds a card or Australian bank account (BECS direct
  debit) on Stripe's setup page. We store only ids, a label ("Visa ending 4242") and expiry month.
- The host ticks an authority to charge (wording in `AUTO_CHARGE_CONSENT`, kept in the audit log with the
  date). LAWYER TO REVIEW this wording before live payments, with the BECS direct debit service agreement
  Stripe shows on its page.
- Enforced when sending a room for review (only once Stripe is switched on). Existing live rooms aren't paused.
- Fee invoices are charged automatically on their due date by the daily job; direct debits are checked again
  the next day; a decline is retried after 3 days. Featured rooms are charged to a saved card straight away
  (direct debit falls back to Stripe's payment page, since it takes days to clear).
- Test mode only, like all payments. Cost: Stripe's normal fees on StudyNest's own account.

## D-063 · 12 Dec 2026 · Payment safety nets and security hardening
- Stripe webhook `/api/stripe/webhook` (signature checked with STRIPE_WEBHOOK_SECRET /
  STRIPE_CONNECT_WEBHOOK_SECRET). The event is only a hint: every payment is confirmed by asking Stripe.
- Daily job re-checks open rent payment pages, so a payment still records if the payer closed the tab.
- Hosts can pay StudyNest fee invoices by card (Stripe Checkout on StudyNest's account).
- Breached passwords refused at sign-up and password change (Have I Been Pwned range check: only 5
  characters of the password's SHA-1 hash leave the server). PASSWORD_BREACH_CHECK=auto (on except localhost).
- Private areas, pay links and reference letters are marked noindex and listed in robots.txt.
- `/.well-known/security.txt` points security reports to the contact form.

## D-062 · 12 Dec 2026 · Enterprise receipts, invoice details, more host types
- One document design for every receipt, tax invoice and statement: logo, both parties with ABNs, numbered
  lines, GST column and totals once StudyNest is GST-registered, payment details, notes, A4 print.
- Anyone can add invoice details in Account (name on invoices, ABN checked with the ATO check digits,
  billing address). They print on new documents.
- Students (or the organisation paying) get a printable rent receipt for every paid amount, in the host's
  name, issued by StudyNest as the platform. Residential rent shown with no GST.
- Hosts choose who is hosting: private host, subletter, boarding house, student accommodation provider,
  university housing or another organisation (organisation name shown to students). New room types:
  boarding house room, student residence. Staff can set a room limit per host after checking registration;
  otherwise the platform limit applies. Online signing stays lodger-only, so boarding houses and student
  residences arrange their own occupancy agreement for now (needs legal advice).
- Menus and buttons use Title Case across the platform (Hayden, 12 Dec).

## D-061 · 12 Dec 2026 · Languages on public pages (Google Cloud Translation, free tier)
- Hayden approved Google Cloud Translation on the free tier (500,000 characters a month, then US$20 per
  million). Switched on with GOOGLE_TRANSLATE=on; uses GOOGLE_TRANSLATE_KEY or the Maps server key with the
  Cloud Translation API allowed. Without it, no language menu shows.
- Public pages only (the site header's language menu): 17 languages chosen for the largest student groups in
  Australia, including Arabic and Urdu right to left. Signed-in areas stay English for now, because sending
  messages, profiles or bookings to Google would share personal data.
- How: the page loads in English, then the browser swaps visible text (and placeholder, aria-label, alt, title)
  for translations from /api/translate. Anything marked translate="no" is never sent: the brand name, the
  org pay page (/pay/[token]) and shared reference letters (/references/[code]).
- Cost control: every string is cached in `translations` (migration 0044) so it is paid for once; a monthly
  budget in `translation_usage` (GOOGLE_TRANSLATE_MONTHLY_CAP, default 450,000) stops new translations before
  the free allowance runs out, and visitors then see English with a note. Rate limit 300 requests per 10
  minutes per address. Google is called with the key in a header, plain-text format.
- A notice bar says the page was translated automatically, words may be wrong and the English version applies,
  with "Show in English". The choice is remembered in the browser only (no cookie).

## D-060 · 11 Dec 2026 · Ad spaces and partner links (batch D3)
- Direct-sold ads only for now: staff type in each ad (advertiser, headline, one line, button words, https link,
  dates, agreed price in cents for the record; invoiced outside the app). Three spaces: home page, room search
  (after the first six rooms) and student home. Every space is OFF until staff switch it on; an ad shows only
  while live, within its dates, in a space that is on. Several live ads in one space rotate at random.
- Always labelled "Ad" with the advertiser's name; links use rel="sponsored". Ad text is screened for contact
  details and swearing. No ad network, no third-party scripts, no cookies.
- Counting: daily totals only. A view counts once half the ad is on screen for a second (browser beacon to
  /api/ads/[id]/view, public on purpose); a click counts at /go/ad/[id] before redirecting. Nothing about the
  visitor is stored. Counts are indicative (not audited against bots).
- Partner (affiliate) links: proposed -> active -> paused. Active ones show on the public /deals page ("Student
  deals"), grouped by category, with a disclosure that StudyNest may be paid and that partners can't affect
  which rooms students see. Clicks go through /go/[slug] (daily totals). Staff deal notes are never shown.
  /deals is in the sitemap and on the student home only while at least one partner is active.
- New staff job "Ads and partners" (permission `marketing`, migration 0043) and a "Marketing" job preset.
- Google AdSense NOT built: it shares visitor data with Google and needs a consent banner and privacy policy
  changes. Asked Hayden; build only if he approves.

## D-059 · 11 Dec 2026 · Detailed reviews and reference letters (batch D2)
- Reviews keep the overall 1-5 stars and add detailed 1-5 ratings. Students rate the room on: room as
  described, cleanliness, host communication, good for studying, value for money. Hosts rate the student on:
  tidy and clean, communication, respected house rules, paid rent on time. Stored in `reviews.aspects`
  (jsonb, migration 0042). Room pages show the averages; hosts see the averages about an applicant.
  Older reviews without detail still count toward stars. Same blind 14-day rule and screening.
- Reference letters (`stay_references`): once a stay has ended, the student can ask their host for one.
  The host writes it ("would you host them again?" + a 50-2,000 character letter, screened for contact
  details and swearing) or declines; one request per stay, and no re-asking after a decline.
- The student sees their letters at /student/references, can print them, and can turn on a private share
  link (/references/[code], 16-character random code, noindex). Turning the link off and on again makes a
  new code, so old links stop working. Hosts the student applies to see written letters automatically.
- Staff can hide or show a letter in Admin > Reviews (audited). A hidden letter disappears everywhere,
  including its share link. Account deletion removes the share code.
- StudyNest does not vouch for a letter: it is the host's own words. Letters never include contact details.

## D-058 · 11 Dec 2026 · Chat upgrade (Hayden asked for "world-class" chat)
- Open conversations update live: the page checks `/api/messages/[id]?after=` every 4 seconds while the
  tab is visible, every 20 seconds after two quiet minutes, and stops while the tab is hidden. No new
  service or websocket (keeps to free hosting); new messages are announced to screen readers.
- "Seen by …" under your latest message once the other side has opened it (team position on support
  threads, the other member on enquiries); "Sent" until then. Messages read live count as read.
- Day dividers, grouped runs from the same sender, a "New" divider at the first unread message, and the
  chat opens there. Inbox shows the latest message, "You:" for your own, and short times.
- Composer: Enter sends and Shift+Enter adds a line (phones keep Enter for new lines), grows as you type,
  character count near the limit, and quick replies for hosts answering enquiries (inserted to edit,
  never sent automatically). Screening of contact details, swearing and rent bidding is unchanged.

## D-057 · 11 Dec 2026 · Team levels, staff tasks and de-identified security export (Hayden asked)
- Levels: Owner, Admin, Staff. "owner" is a new role that always comes with "admin". Only an owner
  can make or remove admins and owners; admins can't change an owner's roles or suspend them; there is
  always at least one owner once one exists. No owner is set by migration: the first admin to press
  "Make me the owner" in All accounts claims it (refused once an owner exists).
- Staff levels are ready-made sets of jobs from D-047: IT support (tech), Support (messages,
  enquiries, privacy), Operations (hosts, rooms, students, campuses), Finance (money), Hiring (careers).
  Admins can still tick individual jobs.
- Staff tasks (`staff_tasks`, migration 0041): any team member can assign a task, either by hand or from
  an enquiry, host, room, student, support conversation or job application page. The assignee must be
  able to open that record (admin or the matching job). Assignees are emailed; "My tasks" in the menu
  shows a count; admins can see the whole team's tasks. Assigner, assignee or an admin can finish,
  reopen or hand over a task. All audited.
- De-identified security export (Admin > Security, Tech job): CSV of security events for 7-180 days.
  Addresses and accounts become codes from a fresh random key each download (linkable within one file,
  never to a person or another file), times rounded to the hour, ids removed from paths, only
  number/true-false details kept. Each download is recorded in the activity log.

## D-056 · 11 Dec 2026 · Supply and demand analytics (Hayden asked)
- Admin > Supply and demand (staff job "campuses") replaces Supply by town: filters by state, town,
  status; KPI tiles; a Google Maps heat map (circle per town, size = activity, colour = gap) in the
  same-origin map frame; top shortage towns; by-state table; 12-week growth charts; town and campus
  tables; CSV export for towns and campuses (logged in the activity log).
- "Students looking" = active student profiles naming a town with no current booking. Campus supply
  = live places within 10 km straight line. Status: shortage (2+ students per place or none), tight,
  balanced, surplus, no activity. State comes from postcode (towns without one show as "No postcode").
- Only counts and town centres rounded to about 1 km; no people or homes. The heat map uses the
  existing browser key (Dynamic Maps free tier), staff-only.

## D-055 · 11 Dec 2026 · Gender, pronouns and same-gender households (Hayden decided)
- No law requires us to collect age or sex. Age: students tick 18+, hosts are age-checked by Stripe
  Identity; no date of birth is stored.
- Optional, self-declared gender (woman, man, non-binary, self-described, prefer not to say) and
  pronouns, in Account > Gender and pronouns. Gender is NEVER shown to anyone; pronouns are shown
  next to a name (room page host card, host's view of an application).
- Hosts choose a household: open to anyone, women only, women and non-binary, or men only. A host may
  only choose one that includes their own gender (so a man can't list a women-only home); checked on
  the server. If a host's gender changes, the household resets to anyone.
- Students only see homes they fit when signed in, and can't apply otherwise. The household is shown
  on the room (card and house rules). Gender changes are kept in the activity log for staff.
- Gender is self-declared (Stripe Identity doesn't give it to us). Confirm state anti-discrimination
  exemptions for shared homes with the lawyer.

## D-054 · 11 Dec 2026 · Photos, About and Careers (Hayden asked; free Unsplash photos approved)
- Public pages use free-licence Unsplash photos, hotlinked from images.unsplash.com as Unsplash's
  terms require, with photographer credits on each page (`src/lib/photos.ts`). CSP img-src allows
  images.unsplash.com on public pages only. No team page (Hayden); About covers mission and values.
- Careers: jobs are written in Admin > Careers (new staff job "careers"), shown on /careers while
  open and before their closing date. Anyone can apply without an account: name, email, optional
  phone, note, CV (PDF or .docx only, checked by its bytes, 4 MB), consent tick, CAPTCHA when on,
  bot trap and the upload rate limit. Max 2 applications per email per job per day.
- CVs are private files (same store as other private documents), shown only to staff with the
  careers job. The CV is deleted when an application is marked "not progressing" or "hired", or
  when the job is deleted; the application record stays. Replies are emailed from the admin page
  and logged; a reply is sent before the record changes, so a failed email changes nothing.

## D-053 · 11 Dec 2026 · Travel times (approved by Hayden: Google Routes, free tier only)
- Room pages show walking, cycling, public transport and driving times to the student's campus,
  any campus, or (signed-in students) a typed address such as a placement.
- Campus times come from Google Routes API (Route Matrix, traffic-unaware Essentials requests;
  public transport for a weekday around 8am) when `GOOGLE_ROUTES=on`. Each room + campus + mode is
  looked up once and saved in `travel_times` (re-looked up only if the room moves). A hard cap of
  `GOOGLE_ROUTES_DAILY_CAP` (default 300) lookups a day keeps use under Google's free 10,000 a month.
- Otherwise, and for typed addresses (never sent to Routes, not saved), we show our own estimate
  from road distance and typical speeds, labelled as such. Public transport is never guessed.
  Every mode has a free "Open in Google Maps" link from the room's approximate area.
- Only rounded minutes and distances reach the browser, never the room's point. Migration 0038.

## D-052 · 11 Dec 2026 · Structured house rules and curfews (Hayden asked)
- Listings can set quiet hours, a guests rule and, for a room in the host's own home only, a
  curfew of 9pm or later (up to 2am). Granny flats and self-contained places are usually
  tenancies, where a landlord can't control when a tenant comes and goes, so curfews are refused
  there (form and database check). Hosts are told strict curfews put adult students off.
- All rules show on the listing before anyone applies and are written into the agreement.
- On the lawyer list: confirm curfew wording for lodgers in each state.

## D-051 · 11 Dec 2026 · Price check (Hayden asked, "like car sales")
- Compares a room's weekly rent with approved StudyNest rooms of the same type and bills setup:
  same town first, widening to the state, then Australia, needing at least 5 similar rooms. If
  there aren't 5, it says so rather than guess.
- Good price = at or below the 25th percentile, Fair = up to the 75th, Above average = over it.
  The room page shows the range, the middle price, the percentile and how common an own
  bathroom, furniture and parking are among similar rooms. Cards show the badge only.
- Guidance only, never a valuation; hosts set their own prices. `src/modules/pricing/price-check.ts`.

## D-050 · 11 Dec 2026 · Marketplace, not property manager (Hayden)
- Slogan "Search. Match. Move In." used across the site. Copy now says StudyNest is a marketplace:
  hosts choose their students and handle the home and repairs; StudyNest provides search,
  matching, checks, agreements and payments. FAQ explains who fixes things and that approval is
  the host's call. The fee is called the "service fee" in public copy (setting key unchanged).

## D-049 · 11 Dec 2026 · Maintenance requests (Hayden asked)
- Students on a confirmed stay log repairs (category, urgency, description) on the booking. The
  host is emailed (urgent flagged) and moves the request forward: seen, being fixed, fixed, with a
  note the student is emailed. Requests never move backwards.
- StudyNest staff see all requests at Admin > Repairs (view only) with host response and fix
  times, for accountability only. There is no staff action and no work-queue count on purpose:
  managing repairs would make StudyNest a property manager. Rate limit 10 a day. Migration 0036.

## D-048 · 11 Dec 2026 · Security monitor and address blocking (Hayden asked)
- `security_events` records failed sign-ins (with a one-way fingerprint of the email, never the
  email), wrong sign-in codes, rate-limit refusals, refused staff actions, blocked addresses trying
  again, and staff/admin sign-ins. Kept 180 days, tidied by the daily job.
- Alerts: 10+ failed sign-ins from one address in an hour (password guessing); 5+ accounts from one
  address (stolen password list); 5+ wrong codes for one account; 3+ refused staff actions by one
  person in a day; blocked addresses still trying. Shown at Admin > Security and emailed in the
  daily summary when anything looks off.
- Staff with the Tech job can block an address for 1, 7, 30 days or until removed; blocked
  addresses can't sign in or sign up. Audited.
- Extra headers: Cross-Origin-Opener-Policy and Cross-Origin-Resource-Policy same-origin,
  tighter Permissions-Policy.
- Acknowledgement of Country (Hayden's wording) in every footer.

## D-047 · 11 Dec 2026 · Staff jobs (permissions) (Hayden asked)
- Admins can do everything. Staff only do jobs an admin ticks in All accounts: Hosts, Rooms,
  Students, Money, Messages and safety, Enquiries, Privacy, Campuses and supply, Tech and security.
  Users and roles, Fees and rates, Agreements wording and the activity log stay admin only.
- Checked on every staff page, action and staff-only file; menus and work counts only show what
  the person can open. Refusals are recorded in the security monitor.
- Existing staff were given every job by migration 0035 so nothing broke; new staff start with none.

## D-046 · 11 Dec 2026 · Help page and "Message us" button (Hayden asked)
- `/support` lists urgent lines (000, Police Assistance Line, Lifeline, 1800RESPECT), each state's
  renting body, housing crisis (Link2home NSW + the federal list for other states), mental health,
  health, food and money, gambling and drugs, and safety. List in `src/modules/support/services.ts`,
  checked 11 Dec 2026; re-check yearly. Linked from the footer and the signed-in account menu.
- A floating "Message us" button (bottom right, all pages except admin and Contact) sends a short
  message through the contact form pipeline: saved to Admin > Enquiries and emailed to the team.
  Signed-in people only type the message. Same rate limit, spam trap and CAPTCHA as Contact.

## D-045 · 11 Dec 2026 · Featured rooms start at A$9.95 a week (Hayden)
- A$9.95 a week including GST, seeded by migration 0034. Changeable (or 0 = off) in Admin > Fees and
  rates; every change is kept in the history.

## D-044 · 11 Dec 2026 · Police check for the main host only (Hayden; replaces part of D-012)
- Only the main host (the person the student signs with) needs a current clear National Police
  Check before rooms go live. Checks for other adults can still be recorded but don't count, and
  one that needs review no longer blocks rooms. Public wording now says "Host police-checked".

## D-043 · 11 Dec 2026 · Company details, header and list paging
- Legal entity is StudyNest Pty Ltd, ABN 85 693 700 364, ACN 693 700 364 (Hayden). Kept in
  `src/lib/company.ts`; shown in the site and app footers, email footers, receipts and invoices.
  `BUSINESS_LEGAL_NAME` / `BUSINESS_ABN` env vars still override it.
- Header: signed-in people keep their account link (My home / Host home / Admin + initials) on
  public pages like Find a room. Full menu only from extra-wide screens; menu button below that, so
  links never cram. Contact moved to the footer and mobile menu.
- Admin users, listings, hosts, bookings and enquiries lists show 25 per page with page links.

## D-042 · 11 Dec 2026 · Cookies and map consent
- We only use essential cookies (sign-in, security). Google Maps sets its own, so maps don't load
  until the person presses "Show maps"; the choice is kept in their browser and can be changed
  on the new Cookies page (`/cookies`). No banner needed while there are no tracking cookies.

## D-041 · 11 Dec 2026 · Report a room
- Signed-in people (not the room's host) can report a room: inaccurate, not available, scam,
  unsafe, discrimination, offensive, other (needs details). One open report per person per room.
  Staff queue at Admin > Listing reports (scam/unsafe/discrimination first, flagged urgent in the
  overview); staff mark actioned or dismissed, audited. Migration 0033.

## D-040 · 11 Dec 2026 · Featured rooms (Hayden asked; price set by Hayden)
- Hosts can pay to feature a live room for 1, 2 or 4 weeks. Price per week is a versioned,
  append-only setting (`price_settings`, Admin > Fees and rates); featuring is OFF until Hayden
  enters a price (0 = off). Paid by card through Stripe Checkout to StudyNest (test mode only),
  confirmed on the return page; buying again extends after the current end.
- Search shows at most 3 featured rooms, only ones that match the search, on page 1 only, in a
  separate box labelled "Featured · paid" with the line "Hosts pay to show these first. They match
  your search, but being featured isn't a recommendation from StudyNest." Rotates daily when more
  than 3 are paid. Featured rooms aren't repeated in the normal results.

## D-039 · 11 Dec 2026 · Nationwide launch and state rules (Hayden)
- Launch is across Australia, not only regional NSW. State is worked out from the postcode
  (`src/lib/au-states.ts`).
- Short stays of 13 weeks or less need a short-term rental registration number where the state has
  a register: NSW (PID-STRA) and WA (register live since 2025, covers hosted rooms under 3 months).
  Other states: not required in code. Rules in `src/lib/state-rules.ts`.
- ACT agreements add the Occupancy Principles note (Residential Tenancies Act 1997 (ACT)).
- Granny flats still need each state's standard residential tenancy agreement (not supported).
- Lawyer to confirm per state: VIC rooming houses and short-stay levy, QLD rooming accommodation,
  SA, TAS short stay rules, and real estate licence position in each state.

## D-038 · 11 Dec 2026 · Error monitoring and backups at $0
- Server errors are recorded in our own database (`error_events`, migration 0032) by Next.js's
  `onRequestError` hook (`src/instrumentation.ts`). Same problem on the same page = one row with a
  count. Emails, numbers, keys and tokens are scrubbed before saving. Redirects and "not found" are
  ignored. Staff see them at Admin > Errors (and in the overview queue) and mark them fixed; the
  daily job emails the team inbox about new ones. Chosen over Sentry etc. for now: free, no new
  company holding our data, and Vercel Hobby only keeps logs for 1 hour. Revisit at launch.
- Nightly encrypted database backup (`.github/workflows/backup.yml`): pg_dump, AES-256 with the
  `BACKUP_PASSPHRASE` secret, kept 30 days as a private GitHub artifact. Off until Hayden adds the
  secret. Guide: `docs/BACKUP_AND_RESTORE.md`.

## D-037 · 11 Dec 2026 · Logo loading screen (Hayden asked)
- While a page loads, people see the StudyNest mark centred with a teal shimmer sweeping across
  it (`src/components/brand-loader.tsx`, CSS mask over a moving gradient, no JavaScript). It
  replaces the plain "Loading…" text on 33 pages and stays still for people who ask their device
  for less motion. Screen readers hear "Loading…".

## D-036 · 11 Dec 2026 · Text size, high contrast and a lighter site (Hayden asked)
- Footer (public, signed-in and admin) has Text size (A, A+, A++ = 100/112.5/125%), a High
  contrast switch and the colour theme. Choices stay on the device; high contrast also follows
  the device's "more contrast" setting. Darker greys, underlined links in text, thicker focus ring.
  Axe checks pass with large text and high contrast on, in light and dark.
- Speed: a client form imported a module that pulled the whole database schema into the browser.
  Fixed (section lists moved to `sections.ts` files); browser code went from 1.6 MB to 1.0 MB
  before compression. `src/app/client-bundle.test.ts` now fails if any browser file reaches
  database code again.
- The before-paint scripts (theme, text size, contrast) live in a plain module,
  `src/components/display-scripts.ts`: imported from a client file, joining them rendered an
  error stub instead of the script.

## D-035 · 11 Dec 2026 · Reminder emails and a daily job (Hayden asked for email alerts)
- Already sent as things happen: new messages, applications, offers, signed agreements, rent
  paid, decisions, sign-in codes, account changes.
- New daily job (`/api/cron/daily`, Vercel Cron at 21:00 UTC = 8am Sydney in summer, 7am in
  winter; free on Hobby, once a day) sends: rent due in 3 days, rent 2 days overdue (only when
  the student pays, and not after they've said they paid), and offers expiring within 2 days.
  Each reminder goes once (`reminders_sent`). It also finishes stays that have ended.
- People can turn reminders off on their account page (`users.email_reminders`); messages,
  offers, payments and security emails always go.
- Needs env `CRON_SECRET` (16+ random characters) in Vercel. Migration 0031.

## D-034 · 11 Dec 2026 · Account deletion requests (Hayden asked for data ownership)
- People ask from Account > Delete your account (password plus a tick box). They get a
  confirmation email and can cancel until staff act. The team inbox gets the account number only.
- Staff action requests at Admin > Deletion requests within 30 days (counter shown, also in the
  overview queue). Open bookings and staff roles block deletion; staff can close a request with a
  reason, which is emailed to the person.
- Deleting removes: name, email, phone, password and sign-in methods, profiles, photos, uploaded
  documents and check records, saved rooms, bank and payout details, rooms and applications that
  never became a booking. Stored files are deleted.
- Kept for 7 years, linked to a closed "Deleted user" account: bookings, rent and fee records,
  receipts, signed agreements, reviews, problem reports, messages and the audit log. The users row
  is never hard-deleted because the audit log and money records are append-only.
- Migration 0030 (deletion_requests). Code: `src/modules/accounts/deletion.ts`.

## D-033 · 11 Dec 2026 · Branded emails (Hayden asked)
- Every email is wrapped in one branded frame (`src/modules/email/layout.ts`): teal header with the
  white StudyNest mark, white card, the main link as a big teal button, a "Staying safe" note
  (our links only go to our domain; we never ask for passwords, codes or payment outside StudyNest),
  and a footer linking to the account page. Plain-text version gets the same footer.
- The logo travels inside each email as an inline image (Resend `content_id`), so it shows while
  the website is private. Brand colours are the current (not final) palette.
- Typed-in text (names, addresses) is always escaped, so it can't turn into HTML in an email.

## D-032 · 11 Dec 2026 · Account management and student photos (Hayden asked)
- Account page: change name, email and password. Email changes are approved from the current
  inbox first, then confirmed from the new one. Password changes sign out other devices and email
  a heads-up. Email and password changes need the current password.
- Names checked against ID (hosts sent for checking or approved, verified students) can only be
  changed by staff, so nobody takes on another person's checked identity.
- Better Auth's raw /update-user, /change-email and /change-password endpoints are closed to
  browsers; changes go through our own pages and rules. (This also stops anyone setting an
  arbitrary profile image link.)
- Students can add an optional profile photo (migration 0029, student_profiles.photo_key; same
  JPEG cleaning and private storage as host photos). Hosts see it only once they have a booking
  with the student, never while choosing between applicants, to keep choices fair (NSW is moving
  to ban photos in rental applications). Staff can always see it.

## D-031 · 11 Dec 2026 · CAPTCHA on sign-up, password reset and contact (Hayden: "if worthwhile")
- Cloudflare Turnstile: free, no puzzles for most people, no tracking cookies. Checked on new
  accounts, password-reset requests and the contact form. Sign-in has none: it already has rate
  limits and the second step, and a CAPTCHA there mostly annoys real people.
- Optional env `NEXT_PUBLIC_TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY` (both or neither). Without
  them the forms work as before (rate limits and the hidden-field trap). The site's security policy
  allows Cloudflare's script and frame only when the key is set at build time, so add the keys and
  then redeploy. If Cloudflare can't be reached, the form asks the person to try again.
- Code: `src/modules/security/captcha.ts`, `src/components/captcha.tsx`, Better Auth captcha plugin.

## D-030 · 11 Dec 2026 · Sign-in codes by app, text or email (Hayden asked; Twilio approved)
- People choose one or more second sign-in steps at Account > Sign-in security: an authenticator
  app (safest, with backup codes), a text message code, or an email code. At sign-in they pick which
  to use ("Other ways to sign in"). Codes last 5 minutes, 5 tries, stored hashed.
- Staff and admins must use an authenticator app; text or email codes don't count for them.
- Text messages go through Twilio (about US$0.05 per text to Australian mobiles, sender name free).
  Optional env `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM`; without them the text option
  says it isn't available yet. Swappable sender in `src/modules/sms` (Mobile Message is a cheaper
  Australian option if volume grows). Texts limited to 5 an hour per person.
- Adding a mobile needs a texted code first (10 minutes, 5 tries). Every change needs the password.
  Turning text codes off removes the number. Migration 0028 (users.mfa_email, mfa_sms, phone_number,
  phone_verified_at; table phone_verifications).
- "Trust this device" was left out on purpose: every sign-in asks for the second step.

## D-029 · 11 Dec 2026 · Rate limits and access safety net (Hayden asked for a security pass)
- Everyday actions are rate-limited per person (or per address for the contact form), counted in
  the database (`action_limits`, migration 0025): enquiries to hosts, applications, offers, problem
  reports, reviews, uploads, staff search, contact form. Logins keep Better Auth's own limits.
  Limits and messages live in `src/modules/security/limits.ts`.
- A unit test reads every private page, action and file route and fails if one doesn't check who
  is asking (`src/app/access.test.ts`). Public routes must say so with an `// access:` comment.

## D-028 · 11 Dec 2026 · Automatic approval of rooms (Hayden chose "rooms only, hosts still checked")
- A room sent for review goes live by itself only when every check passes. Otherwise it waits for
  staff, and the listing page says why. New hosts are never approved automatically.
- Checks (`src/modules/listings/auto-approve.ts`): host approved; police checks clear; not the
  host's first room; host account at least 2 weeks old; at least 3 photos; address found on the map;
  no contact details, links or swearing in the text; no scam wording; description, address or any
  photo not copied from another host; price within half to double the town's middle price (when 3+
  live rooms); NSW short-term rental number when short stays are possible; staff never asked for
  changes or turned it down before; no open problems or reported messages; no low or hidden reviews;
  not re-sent 3+ times in 30 days.
- 10% of automatic approvals are spot-checked by staff (Admin > Listings > Spot checks). Staff can
  pass it or take it off search and ask the host for changes. Photos are not checked by a machine.
- On by default (migration 0026 seeds it); admins switch it off or change the spot-check share in
  Fees and rates. Photo fingerprints (sha256) added in migration 0027.

## D-027 · 11 Dec 2026 · Admin console redesign (Hayden)
- Hayden asked for a more enterprise, high-end admin area with better menus, analytics, autofill and motion.
- Sidebar grouped by job (Work queue, People, Rooms, Bookings and money, Records) with counts beside
  pages that have work waiting. Counts and the overview's "Needs attention" list come from one function
  (`attention()` in `src/modules/admin/analytics.ts`), so they always agree.
- Quick search in the top bar (press / or Ctrl+K) with suggestions as you type: account numbers,
  names, emails, booking refs (SN-BK-…), receipt numbers (SN-…), rooms. Suggestions come from
  `/admin/search/suggest` (staff with an authenticator app only); Enter opens `/admin/search`.
- Overview: key marketplace numbers and 12-week bar charts (one series each, table view for screen
  readers). Computed on each visit from the database; no third-party analytics or tracking added.
- Motion is short fades and bars growing in; none when the device asks for reduced motion.

## D-026 · 11 Dec 2026 · Account numbers (Hayden)
Hayden asked for an account number per person so staff manage people by number instead of email.
Every user gets one "AC-" + 7-digit number, the same across student and host sides, made by the
database from a scrambled sequence (unique, and it doesn't reveal how many accounts exist). Shown on
the Account page, host receipts, statements and fee invoices, and in admin lists; Admin > Users
searches by it.

## D-025 · 11 Dec 2026 · Map view in room search (Hayden)
Room search has a List / Map switch. The map shows price pins at each room's APPROXIMATE area (the
same grid square as room pages, never the home); rooms in the same square share a pin. Signed-in
people only, like other maps, to stay within Google's free allowance (D-013). Runs in its own frame
(/maps/rooms) under the Google map content policy.

## D-024 · 11 Dec 2026 · Direct payments, fee invoices, payment watch, rent and fee decreases, message screening (Hayden)
Hayden asked for these on 11 Dec. What was built:
- Students can pay by card (Stripe, fee taken on the way), or by bank transfer or Centrepay straight
  to the host. Centrepay can't go through StudyNest, and NSW tenancies need a fee-free way to pay.
  Hosts add their bank details and Centrepay reference in Payments; only their own booked students
  who chose that method see them. The student says "I've paid"; the host (or staff) confirms
  receipt, which records the rent receipt, the fee in the ledger and a fee invoice due in 14 days.
  Staff mark invoices paid. Env `FEE_INVOICE_PAY_TO` prints how to pay (optional).
- Payment watch (Admin): rent over 7 days late, student-says-paid not confirmed after 5 days,
  overdue fee invoices, bookings cancelled after signing, bookings moved off card. Worked out on
  each visit; nothing automatic happens to anyone.
- Rent and fee can only go DOWN during a booking, with both sides agreeing (host and student for
  rent; staff offer and host accepts for the fee), applied to unpaid amounts. Increases are refused
  in code and by a database check.
- No rent bidding: rent is fixed at the listed price on the application; messages or applications
  offering or asking for more are refused with an explanation.
- Host-student messages, until the stay starts (booking confirmed and start date reached): phone
  numbers, emails, links, handles, street addresses, BSB/account/ID-style numbers are masked and
  swearing is hidden. Phone and email on the agreement page also wait until the stay starts. Messages
  are text only (no uploads or images exist).

## D-023 · 10 Dec 2026 · Ending stays, reviews and problem reports (build)
Part of Hayden's ask to build the whole student side. Weekly stays can be ended early by either
side with the agreement's notice; the stay ends at the end of a rent week, later unpaid rent is
cancelled, and the end can't fall before rent already paid. Short (upfront) stays can't be ended
in the app: ending one early means a refund, which staff arrange with the host in the host's own
Stripe account (refunds are not automated). A booking with nothing paid can be cancelled by either
side. Stays finish on their end date. Reviews: each side can review once, for 30 days after the
stay; reviews stay hidden until both are written or 14 days pass, contact details are refused, and
staff can hide (never edit) a review with a reason. Students' reviews show on the room page (first
name and month); hosts' reviews of a student show only to hosts the student applies to. Problems:
either side reports one (payments, condition, behaviour, safety, other) from the booking page; the
team inbox is emailed (marked SAFETY when relevant), staff resolve it in Admin > Problems with a note
the reporter sees. Each side sees only the problems they raised.

## D-022 · 10 Dec 2026 · Bookings, rent payments and short stays (build, test mode)
Follows Hayden's asks for paid-upfront short stays (NSW STRA rules) and a payer field for
organisations. A booking is made when the student signs. Stays of 13 weeks or less (NSW short-term
rental: 3 months or less) are paid in one payment when signed; longer stays weekly in advance, first
week on signing. Payment is Stripe Checkout as a direct charge on the host's own Stripe account,
with StudyNest's fee (versioned `management_fee_bps` at the moment of payment) as the application
fee (D-010). A payment is recorded only after the server asks Stripe (return page or "check again"),
then the host gets rent and fee receipts in the ledger. Short stays need the listing's STRA number
(PID-STRA-...), copied to the booking and shown on the room page; the exclusion-register check stays
manual for staff. A student can say an organisation pays and share a pay link (amounts, room headline
and town only). Hosts must have payouts ready before making an offer. No bond is taken (the draft
agreement says so) until legal advice on holding bonds. Refunds, cancellations and move-out are M24.
TEST MODE ONLY: live Stripe keys are refused in code.

## D-021 · 10 Dec 2026 · Offers and in-app signing with draft wording (Hayden)
Hayden chose (card) to build offers and signing now with a plain-English DRAFT lodger agreement,
clearly marked not final and for testing only, until a lawyer approves the wording. The wording
lives in `src/modules/agreements/templates/lodger-v1.ts`; `agreement_templates` records whether a
lawyer approved that version (an admin records who and when in Admin > Agreements). Every
agreement made from a draft version shows a DRAFT warning on screen and in print, forever.
Flow: host makes an offer from an open application (start, weeks, notice 1-8 weeks; rent fixed
at what the student applied for), which freezes the full text with a SHA-256 fingerprint and
records the host's signature; the student has 7 days to sign or decline. A signature is the
typed full name (must match the account), a ticked consent statement, time, IP, browser and the
hash of the text signed (Electronic Transactions Act style: identifies the person, shows intent,
consented). Once both sign, each sees the other's email and phone. Only rooms in the host's home
(lodgers) are supported: granny flats and self-contained places need the NSW standard residential
tenancy agreement, which isn't built. No bond is taken (bond and rent payment come in M23).

## D-020 · 10 Dec 2026 · Applications, proof of income and affordability (Hayden)
Students apply with dates and a note once their profile is complete and they are a verified
student (D-019). Hosts see the profile (not phone, email or emergency contact), the Student
verified badge and an affordability badge only: "Rent covered", "Rent is a stretch" or "Income
not checked yet". Proof of income is optional: staff open the documents, enter each income line
into the calculator (category, amount, frequency, converted to weekly: month = 52/12 weeks,
year = 52), plus savings and any written family guarantee, and save. Saving records the
working (append-only, valid 6 months) and deletes the documents. Rule (Hayden): rent is covered
when it is at most 50% of verified weekly money in, OR savings plus guarantee pay for the whole
stay. The 50% is `platform_settings.affordability_max_rent_percent` (Admin > Fees and rates).
Hosts can shortlist or decline (optional reason shown to the student); offers, agreements and
signing come in M22. Migration 0019 rebuilds the `platform_setting_key` enum instead of
ADD VALUE so the new setting can be seeded in the same migration run.

## D-019 · 10 Dec 2026 · Student verification and access needs (Hayden)
Students prove they study by (1) a 6-digit code sent to an address ending .edu.au (code
hashed, 30-minute expiry, 5 tries, 5 codes a day; one address can verify only one account) or
(2) a document (enrolment letter, CoE, student ID card, placement letter) that staff check at
`/admin/students`. As with every document we check, the file is deleted when staff record the
outcome; we keep type, outcome, date and reviewer. The "Student verified" badge lasts 12 months.
Access features are a fixed list (step-free, wheelchair, accessible bathroom, ground floor,
hearing/vision supports, assistance animal): students record needs, listings record what they
offer (a material change, so staff re-check it), search filters on them and matching weighs
them (20 points). An assistance animal is never treated as a pet. Hosts in their own home may
be exempt from the Disability Discrimination Act's accommodation rules (small shared homes),
so we show and match rather than force; get legal advice before any wording says otherwise.

## D-018 · 10 Dec 2026 · Room search is public; matching is explainable
Anyone can browse live rooms at `/rooms` (Hayden asked for a full student experience; hosts want
reach). A room is live only when the room is approved, the host is approved and every adult in the
home has a current clear police check. Public pages show suburb and town only, never the street
address; the map circle (signed-in only) is snapped to a ~1 km grid. Match scores use fixed, published
rules (budget, dates, stay length, type of place, must-haves, distance to campus, smoking, pets) and
show the reasons, never anything about a student's background. Only students can save rooms or ask a
host a question; contact details in questions are hidden until a stay is agreed.

## D-017 · 10 Dec 2026 · Student side: what we collect, affordability, short stays (Hayden)
Phase 3 plan: https://claude.ai/artifact/8MEmUw3XePi9DZ2ZAkS7fj. Student profiles hold only what a host
needs and matching uses. NSW's coming rental-application limits (expected early 2027) rule out photos,
social media and information about children, so none are collected. Students confirm they're 18+
(under-18 placements stay off). Campuses are added by staff and geocoded, never typed by students.
Proof of income (Hayden, cards): staff check documents with an affordability calculator and the files
are deleted; hosts see only "Rent covered" or "Rent is a stretch". Covered = rent at most 50% of
verified weekly money in (admin setting), or savings or a family guarantee covering the whole stay.
Short stays and clinical placements are paid upfront with our fee taken in transit; stays of 3 months
or less follow NSW short-term rental rules (STRA registration number shown, exclusion register,
3-year records). Bookings record who pays, so institutions can book later.

## D-016 · 10 Dec 2026 · Proof of the right to host, file deleted after check (Hayden)
Hosts upload documents that match their answer in "Permission to host" before they can send their
details: owner = ownership (council rates notice or title search) + residence (utility bill or bank
statement, last 3 months); renter = their lease + the landlord's or agent's written permission;
manager/agent = the owner's signed written authority. PDF, JPEG or PNG up to 4 MB, checked by file
contents. Files sit in private storage (Vercel Blob now, S3 at launch) and only staff with an
authenticator app can open them (`/api/host-proofs/[id]`, no caching). Hayden chose (card, 10 Dec):
**staff record the outcome and the file is deleted in the same step**; we keep only type, outcome,
date, who checked and a short note (no numbers). Hosts can't be approved until every needed document
is accepted. Hosts approved before this aren't sent back for documents. Per host (their home), not per
room. Ask a lawyer whether a strata by-law or mortgage-holder consent also needs proof.

## D-015 · 10 Dec 2026 · Dark mode and accessibility bar (Claude, within Hayden's host polish ask)
Dark mode follows the device setting, with an Auto / Light / Dark switch in the footer (kept in the
browser's localStorage only; an inline head script applies it before paint). Pages keep the same
colour names; `src/app/globals.css` points them at dark values in dark mode, so no `dark:` classes are
needed. Role tokens stay fixed in both modes: `surface` (cards; use instead of `bg-white`),
`brand-hover`, `brand-deep`, `on-brand`. Buttons stay the logo teal with white text. Print is always
light. Bar: every public and host page passes axe WCAG 2.2 AA in light and dark
(`tests/e2e/a11y.spec.ts`); visible focus ring; reduced motion respected.

## D-014 · 10 Dec 2026 · Money ledger, receipts and GST wording (Claude, within Hayden's host build-out ask)
- Every amount between StudyNest and a host goes in an append-only ledger (`ledger_entries`, database
  trigger): integer cents, a numbered document (SN-000001...), corrections as new entries, never edits.
  Rent and the management fee from bookings (Phase 3) use the same table and receipts.
- StudyNest isn't registered for GST, so documents are "Receipts" that say no GST is included. Only once
  an admin records GST registration (Fees and rates, from a date, no backdating) do our fees become
  "Tax invoices" showing the GST inside (GST-inclusive, D-007). Business name and ABN come from
  BUSINESS_LEGAL_NAME / BUSINESS_ABN.
- Police check fees (D-012) are recorded by staff when paid and refunded after the host's first
  successful hosting; nothing is charged by card yet (no provider contract or price yet).
- Statements per Australian financial year, printable (browser "Save as PDF", no PDF library) and CSV.
- Host Payments page reads the host's own Stripe balance and payouts live (test mode, D-010); nothing
  from Stripe is stored.

## D-013 · 10 Dec 2026 · Google Maps, capped at the free tier (Hayden)
- Google Maps Platform: Geocoding (server key, once per address change), Maps JavaScript (browser key
  limited to our site), Places for address autocomplete later. Daily quotas of 300 requests per API
  keep us under the free 10,000 a month; A$1 budget alert. Students see only a ~1 km area, never the
  exact point; staff see both.
- Maps run inside a same-origin frame (/maps/area, signed-in only) with Google's content policy, so the
  rest of the site keeps the strict policy (D-008). Without keys, maps are hidden.

## D-012 · 10 Dec 2026 · Police checks before rooms go live (Hayden)
- No room goes live (approved, or resumed after a pause) until every adult in the home, the host
  included, has a current clear National Police Check. Hosts can still be approved and set up rooms.
- Until a provider is approved (research recommends National Crime Check), staff record what they saw
  on the certificate: name, date, outcome. No copies or certificate numbers. Valid 3 years from the
  certificate date (research default; confirm before launch). The database slot is provider-agnostic.
- Not yet enforced: taking a live room offline when a check expires (Phase 3 search will hide them).

## D-011 · 10 Dec 2026 · Host photo ID with Stripe Identity (Hayden)
Hosts verify their photo ID with Stripe Identity (document plus selfie) instead of only a staff video
call. Cost: first 50 verifications free, then A$2 each (stripe.com/au/identity, checked 10 Dec 2026).
StudyNest stores only the result; ID images stay with Stripe, so the privacy policy must say so.
Relying on payout onboarding alone was rejected: it happens after approval, may not include a document
or selfie check, and its result isn't visible to us on Standard accounts.

## D-010 · 10 Dec 2026 · Payments: Stripe Connect, straight to the host (Hayden)
Rent is charged on the host's own Stripe account (Connect direct charges); StudyNest's 13%
(GST-inclusive) management fee is taken as an application fee on the way through, so StudyNest
never holds rent. The host pays Stripe's card fee (1.65% + A$0.30 domestic, from Oct 2026); no
Connect platform fees for StudyNest. Hayden's view: no real estate licence is needed on this model.
Live payments stay off (test mode only) until a lawyer confirms the licensing position, because the
NSW rule concerns collecting rent for a fee, not only holding money. Granny-flat tenancies need a
fee-free way to pay rent (bank transfer), so that option must stay available.
Built (milestone 10): host accounts are created with Accounts v1 controller properties matching a
Standard account (full Stripe Dashboard, host pays fees, Stripe covers negative balances and collects
identity and bank details), onboarded through Stripe-hosted Account Links. Test mode is enforced three
ways: `STRIPE_SECRET_KEY` accepts only `sk_test_`/`rk_test_`, the client refuses live keys, and the
`host_payout_accounts` table refuses `livemode = true` (going live needs a deliberate migration).
Update 10 Dec 2026: Stripe refuses Accounts v1 creation for new Connect platforms, so host accounts
now use Accounts v2 (`/v2/core/accounts`, dashboard `full`, fees and losses collector `stripe`,
merchant `card_payments`) and v2 Account Links, pinned to Stripe-Version `2026-11-18.endive`. Same
Standard-style behaviour; balance, payouts and Identity stay on v1.

## D-009 · 10 Dec 2026 · Listing photos in Vercel Blob during preview (Hayden)
Private Vercel Blob store on the Hobby plan: free (1 GB), never billed; uploads pause if the limit is
hit. Behind a small storage interface so it moves to Amazon S3 at launch. Photos stay private until a
listing is approved.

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
