# Deployment

## Now (build stage)
Not deployed yet. Optional: connect the repo to a Vercel Hobby project for private preview links
(keep previews protected; Hobby must not host the public business site).

## Launch (AWS, Sydney) — runbook to be written in milestone 6
Outline: AWS account → RDS PostgreSQL (encrypted, backups on) → Lightsail instance with Docker →
build and run the `Dockerfile` image → HTTPS via Lightsail load balancer or Caddy → SES domain
verification → uptime check on `/api/health`.
Production deployment needs Hayden's approval.
