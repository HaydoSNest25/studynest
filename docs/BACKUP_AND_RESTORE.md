# Backups and restoring (D-038)

Plain-English guide for Hayden. What is backed up, where, and how to get it back.

## What we keep, and where

| What | Now (preview) | At launch (AWS) |
|---|---|---|
| Database (accounts, rooms, bookings, money records) | Neon keeps a short history you can rewind to (see Neon > your project > Settings > History window), **plus** our nightly locked copy in GitHub (below) | RDS automated backups (set retention to 14–35 days) and point-in-time restore, plus the same nightly locked copy |
| Photos and documents waiting for checks | Vercel Blob (private). Not backed up: photos can be uploaded again; documents are deleted after checks anyway | S3 with versioning turned on (keeps old copies for 30 days) |
| Code and settings | GitHub (every change is kept) | Same |
| Secrets (keys, passwords) | Vercel and GitHub settings. Keep your own copy in a password manager | Same, plus AWS |

## Turning on the nightly backup (one-off, 2 minutes)

1. Make up a long passphrase (6+ random words) and save it in your password manager as "StudyNest backup passphrase". **Without it, backups can't be opened, by anyone, including us.**
2. GitHub > the studynest repository > Settings > Secrets and variables > Actions > New repository secret.
   Name: `BACKUP_PASSPHRASE`, value: the passphrase. Save.
3. GitHub > Actions > "Back up database" > Run workflow, to take the first one now. It should finish green in about a minute.

From then on it runs every night at about 4am Sydney. Each copy is kept for 30 days on that run's page under "Artifacts". It's locked (AES-256), so even someone who got into GitHub couldn't read it without the passphrase.

## Restoring

Always restore into a **new, empty** database first and check it, rather than over the live one.

**Rewind with Neon (fastest, for "something went wrong in the last few hours"):**
Neon > project > Branches > main > Restore > pick a time before the problem. Neon can restore to a
new branch first so you can look before switching. Ask Claude to walk you through it.

**From a nightly copy (anything up to 30 days back):**
1. GitHub > Actions > "Back up database" > open the night you want > download the artifact (a zip).
2. Give Claude the zip location and a new empty database's connection string through a secret or
   environment variable, never in chat. The steps Claude runs are:
   ```
   gpg --decrypt studynest-<date>.dump.gpg > db.dump        # asks for the passphrase
   pg_restore --no-owner --no-privileges --dbname "$NEW_DATABASE_URL" db.dump
   ```
3. Check the restored copy (sign in on a preview pointed at it), then switch `DATABASE_URL` in
   Vercel and GitHub to the new database and redeploy.

## Practise once

Do a test restore into a spare Neon branch once now and then every 6 months. A backup you've never
restored is only a hope.

## At launch on AWS

- RDS: automated backups on, retention 14–35 days, deletion protection on, encrypted.
- S3: versioning on, lifecycle rule to delete old versions after 30 days.
- Keep the nightly GitHub copy as a second, separate copy.
