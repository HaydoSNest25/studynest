# Deployment

## Now: private preview (Vercel Hobby)
- https://studynest-ten-zeta.vercel.app, protected by Vercel Authentication. Every merge to `main`
  redeploys it. Hobby is non-commercial: it must not host the public business site.
- Settings live in Vercel > Project > Settings > Environment Variables (see the table below).
- Server code runs in Sydney (`syd1`, set in `vercel.json`) next to the Neon database in Sydney.
  Vercel's default is Washington DC, which made every database call cross the Pacific and time out.
- Database changes: GitHub > Actions > **Migrate database** > Run workflow > type `migrate`.
- Photo storage: a **private** Vercel Blob store connected to the project (Storage > Create > Blob >
  Private, connect to all environments, then redeploy). Vercel then sets `BLOB_STORE_ID` and the app signs
  in automatically. Without it, photo upload is hidden and says it isn't switched on yet.
- Host payouts (test mode): in Stripe, switch to **Test mode** (sandbox), go to Connect and finish the
  platform setup, then Developers > API keys > copy the **test** secret key (`sk_test_...`). Add it in
  Vercel as `STRIPE_SECRET_KEY` (sensitive) and redeploy. Never paste it in chat. Live keys are refused.
  Without the key, the "Getting paid" section is hidden from hosts.
- Host photo ID (Stripe Identity, D-011): uses the same `STRIPE_SECRET_KEY`. In Stripe, open Identity
  and activate it (test mode first). Without the key, hosts are told staff will check ID on a video call.

## Public pre-launch site on studynest.au (D-079, needs Hayden's yes)
Today studynest.au is attached to an old Vercel project (studynestvercelsite2-rp1r) and GoDaddy's DNS points
it elsewhere (A record 204.69.207.1), so nothing loads. To go live:
1. Vercel > Settings > Billing: upgrade the team to Pro (Hobby is non-commercial, D-001).
2. Project **studynest** > Settings > Environment Variables: `PUBLIC_SITE_HOSTS` = `studynest.au,www.studynest.au`
   (Production). Optional: `SITE_INDEXABLE` = `true` so Google can list the public pages.
3. Old project studynestvercelsite2-rp1r > Settings > Domains: remove `studynest.au`. Project **studynest** >
   Settings > Domains: add `studynest.au`, and `www.studynest.au` redirecting to it.
4. Project **studynest** > Settings > Deployment Protection: Vercel Authentication from "All Deployments" to
   "Standard Protection". The vercel.app addresses stay private; only studynest.au opens.
5. Redeploy production (pages read the setting when they are built).
6. GoDaddy > studynest.au > DNS: change the `@` A record to the address Vercel shows (216.198.79.1 on 12 Dec) and
   set `www` as a CNAME to the value Vercel shows. Leave every MX and TXT record (email) as it is.
7. Check: https://studynest.au loads, /sign-in goes to the home page, a test message from /contact reaches
   Admin > Enquiries. Staff sign in at the vercel.app address as before (BETTER_AUTH_URL unchanged).

Opening in stages (each needs Hayden's yes; change the variables in Production, then redeploy):
- **Now (info only):** `PUBLIC_SITE_HOSTS` set, `PUBLIC_SIGNUPS` and `PUBLIC_LOGIN` unset or `off`.
- **Early January, account creation:** `PUBLIC_SIGNUPS` = `on`, `BETTER_AUTH_URL` = `https://studynest.au`,
  `AUTH_EXTRA_ORIGINS` = `https://studynest-ten-zeta.vercel.app` (so staff can still sign in there). Check: a new
  account can be made and confirmed on studynest.au, /sign-in still goes home, staff sign-in on vercel.app works.
  Known gap: the "you already have an account" email links to /sign-in, which goes home until login opens.
- **Mid January, full app:** `PUBLIC_LOGIN` = `on` (or remove `PUBLIC_SITE_HOSTS`). Check sign-in on studynest.au.
To close a stage again, set the switch back to `off` and redeploy.

## Launch: AWS Sydney runbook
Production deployment needs Hayden's approval. Do this with Claude, one stage per session, and tick
each step off. Nothing here is automated yet on purpose: every step is visible and reversible
until the domain is switched over (stage 7).

### What we are building (plain English)
```
visitor ──https──▶ Lightsail server (Sydney)            ──private network──▶ RDS PostgreSQL (Sydney)
                   ├─ Caddy: free HTTPS certificate,                          encrypted, daily backups
                   │   passes the visitor's real IP on
                   └─ StudyNest app (Docker container)  ──▶ SES (emails)  ──▶ S3 (photos, later)
```
Expected cost about US$27–34 a month (approved 2026-12-10). Set an AWS budget alert first.

### Stage 1 — AWS account safety (once)
1. Create the AWS account with a dedicated email address; turn on MFA for the root user, then stop
   using root.
2. Create an IAM Identity Center user for Hayden with MFA; do all work as that user.
3. Billing > Budgets: a monthly budget of US$40 with email alerts at 80% and 100%.
4. Set the console region to **Asia Pacific (Sydney) ap-southeast-2** for everything below.

### Stage 2 — Database (RDS PostgreSQL)
1. RDS > Create database: PostgreSQL 16, Free tier/Single-AZ, `db.t4g.micro`, 20 GB gp3.
2. **Encryption on** (default KMS key), **automated backups 7 days**, deletion protection on,
   **Public access: No**.
3. Master password: generated by AWS Secrets Manager or a password manager. Never in chat or email.
4. Lightsail > Account > Advanced: **enable VPC peering** for Sydney so the server can reach RDS.
   Allow the Lightsail range (172.26.0.0/16) on port 5432 in the RDS security group, nothing else.
5. Connection string goes in `.env.production` on the server as
   `DATABASE_URL=postgres://USER:PASSWORD@HOST:5432/studynest?sslmode=require`.

### Stage 3 — Email (SES)
1. SES > Identities: verify `mail.studynest.au` (DKIM records at GoDaddy, as with Resend).
2. Request production access (leaves the SES sandbox); explain: account emails only, no marketing.
3. Until the SES code swap is done, keep using Resend (`RESEND_API_KEY`); the swap is a small
   change in `src/modules/email/send-email.ts`.

### Stage 4 — Server (Lightsail)
1. Lightsail > Create instance: Sydney, Linux/Ubuntu LTS, the US$7/month (1 GB) plan or larger.
2. Attach a **static IP**. Networking: allow only ports 22 (SSH, restricted to Hayden's IP if
   practical), 80 and 443.
3. Install Docker and Caddy (Claude provides the exact commands at the time), turn on automatic
   security updates (`unattended-upgrades`).
4. Create `/srv/studynest/.env.production` readable only by root (`chmod 600`), with the variables
   in the table below. This file is the only place production secrets live on the server.

### Stage 5 — First run
1. On the server: `git clone` the repo (read-only deploy key), then
   `docker build -t studynest .` and `docker build --target migrate -t studynest-migrate .`
2. Apply database changes: `docker run --rm --env-file .env.production studynest-migrate`
3. Start the app: `docker run -d --restart unless-stopped --name studynest -p 127.0.0.1:3000:3000 --env-file .env.production studynest`
   (bound to 127.0.0.1 so only Caddy can reach it).
4. Grant Hayden admin on the new database: `docker run --rm --env-file .env.production studynest-migrate pnpm db:grant-role <email> admin`
   after signing up.

### Stage 6 — HTTPS with Caddy
`/etc/caddy/Caddyfile`:
```
studynest.au, www.studynest.au {
  reverse_proxy 127.0.0.1:3000
}
```
Caddy gets and renews the certificate itself. It also replaces any `X-Forwarded-For` header a
visitor sends with their real address, which is what login rate limits use, so the defaults
(`AUTH_IP_HEADER=x-forwarded-for`, no `AUTH_TRUSTED_PROXIES`) are correct here.
If a Lightsail/AWS load balancer is ever put in front, set `AUTH_TRUSTED_PROXIES` to the load
balancer's private address range so rate limits keep working (see docs/SECURITY.md).

### Stage 7 — Go live (needs Hayden's approval)
1. GoDaddy DNS: point `studynest.au` and `www` A records at the Lightsail static IP.
2. Check: https works, `/api/health` returns ok, sign-up email arrives, contact form saves and emails.
3. Uptime check (free tier of an uptime monitor) on `https://studynest.au/api/health`.
4. Only after legal pages are live: `SITE_INDEXABLE=true` and restart the container, so search
   engines may list the site.

### Updating to a new version
`git pull` → rebuild both images → run the migrate image → `docker stop studynest && docker rm studynest`
→ start the new container (stage 5 step 3). About 30 seconds of downtime. Roll back by checking out
the previous commit and repeating. Database changes are written to be backwards compatible.

### Backups and recovery
- RDS takes automated daily snapshots (7 days) and supports point-in-time restore.
- Before any risky database change, take a manual snapshot (RDS > Snapshots > Take snapshot).
- Test a restore into a temporary database once before launch, then every quarter.

## Environment variables
| Variable | Where | What it is |
|---|---|---|
| `DATABASE_URL` | Vercel, server, GitHub secret | Database connection (secret) |
| `BETTER_AUTH_SECRET` | Vercel, server | Signs logins, encrypts 2FA secrets. `openssl rand -base64 32`. Secret; a new one per environment |
| `BETTER_AUTH_URL` | Vercel (production), server | The site's address, e.g. `https://studynest.au` |
| `EMAIL_FROM` | Vercel, server | `StudyNest <no-reply@mail.studynest.au>` |
| `RESEND_API_KEY` | Vercel, server (until SES) | Email sending key (secret) |
| `CONTACT_NOTIFY_EMAIL` | Vercel (production), server | Inbox told about new enquiries |
| `SITE_INDEXABLE` | server, at launch | `true` lets search engines list the site |
| `BLOB_STORE_ID` | Vercel (set automatically) | Private photo store. At launch replaced by S3 settings |
| `BLOB_READ_WRITE_TOKEN` | only outside Vercel | Photo store key (secret), if not using Vercel's automatic sign-in |
| `GOOGLE_MAPS_SERVER_KEY` | Vercel, server | Google key restricted to Geocoding API and Routes API (secret). Daily quota 300 each (D-013, D-053) |
| `GOOGLE_ROUTES` | Vercel, server | `on` to use Google Routes for travel times (free tier only, D-053). Default `off` = our estimates |
| `GOOGLE_ROUTES_DAILY_CAP` | Vercel, server | Optional. Google lookups per day, default 300 (keeps under the free 10,000 a month) |
| `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY` | Vercel | Google key restricted to our website, Maps JavaScript + Places. Daily quota 300 |
| `STRIPE_SECRET_KEY` | Vercel, server | Stripe **test** secret key for host payout setup (secret). Live keys refused until legal advice (D-010) |
| `AUTH_IP_HEADER` | optional | Header holding the visitor IP. Default `x-forwarded-for` (right for Vercel and Caddy) |
| `AUTH_TRUSTED_PROXIES` | optional | Our own proxies' IPs/ranges, only if a load balancer is added |
