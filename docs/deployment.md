# Deployment

Status: **built and rehearsed on a computer, not yet run on AWS.** Everything below that touches
AWS (instances, roles, the bucket, SSM, GHCR pulls, a real certificate) is written but untested
until the two machines exist. The rest is tested; see "What the rehearsal proves".

## The shape

Two machines, no load balancer, no managed database (owner decisions D7 and D8).

| Machine | Size | Runs | Open to the internet |
|---|---|---|---|
| App | 2 vCPU / 4 GB, 50 GB encrypted gp3 | Caddy (HTTPS, the web app, `/api`), api, worker, Postgres 16 | 80 and 443 |
| Segmenter | 2 vCPU / 4 GB | SAM 2.1 Tiny behind port 8800 (ADR-001) | nothing: 8800 only from the app machine's security group |

Files go to one private S3 bucket through the instance role (no keys on any machine). Secrets live
in SSM Parameter Store under `/houseapp/` and are written to `/opt/houseapp/.env` (root only, mode
600) at deploy time. Admin access is AWS Systems Manager Session Manager: no SSH port.

## Try it on this computer first

```bash
infra/rehearse.sh up            # builds the production images, deploys them (a few minutes the first time)
infra/rehearse.sh status        # http://localhost:8088, or https://localhost:8443 (Caddy's own certificate)
E2E_PHOTO=<house photo> infra/rehearse.sh e2e       # the whole flow in a real browser
infra/rehearse.sh release-test  # good release, broken release (must roll back by itself), manual rollback
infra/rehearse.sh drill         # backup, then restore into a scratch database
infra/rehearse.sh down          # stop (data stays)      infra/rehearse.sh purge   # stop and delete its data
```

It runs beside the development stack with its own ports, volumes and generated secrets in the
git-ignored `.rehearsal/`. `REHEARSAL_REAL_AI=1` uses the Groq key from `backend/.env` instead of the
fake photo check.

### What the rehearsal proves

- The production images start and work with `APP_ENV` set up like production (secure cookies,
  no test tools in the image).
- Caddy serves the app over HTTPS, proxies `/api`, sends the security headers, and the page and its
  S3 images work under the Content-Security-Policy.
- `deploy.sh`: backup first, migrations, health-gated restart, automatic return to the previous
  release when the new one does not become healthy, and a refusal (nothing changed) when the image
  is missing. `rollback.sh` goes back one release with users and data intact.
- `backup.sh` and `restore-drill.sh`: a dump restores into a scratch Postgres and the app reads the
  restored migration version.

### What it cannot prove (first time on AWS)

- `fetch-secrets.sh` against real SSM, the instance role and the bucket policy.
- Pulling private images from GHCR (`GHCR_TOKEN`), the GitHub Actions build workflow
  (`.github/workflows/build-images.yml`, manual only).
- A real Let's Encrypt certificate and DNS.
- `bootstrap.sh` on Amazon Linux 2023 or Ubuntu 24.04, the systemd backup timer, the security groups
  between the two machines.
- Real S3 behaviour (the rehearsal uses RustFS).

## What you provide

1. An AWS account and region (the files assume `ap-south-1`).
2. The two instances: app (2 vCPU / 4 GB, 50 GB encrypted gp3, Elastic IP) and segmenter (2 vCPU / 4 GB),
   each with an instance profile made from `infra/iam/` (trust: `trust-ec2.json`; policies:
   `app-box-role-policy.json`, `segmenter-box-role-policy.json`; also attach AWS's
   `AmazonSSMManagedInstanceCore` so Session Manager works). Replace `BUCKET_NAME`, `REGION`, `ACCOUNT_ID`.
3. A private S3 bucket (block public access, default encryption, versioning on; apply
   `infra/iam/s3-lifecycle.json`). No CORS rule is needed while the browser only displays the images.
4. Security groups: app = 80 and 443 from anywhere; segmenter = 8800 from the app machine's group only.
5. A domain name pointing at the app machine's Elastic IP, or none (`SITE_ADDRESS=:443` with
   `TLS_MODE=internal`: a certificate Caddy makes itself, the browser warns once).
6. SSM SecureStrings (names only; the values are yours):
   `/houseapp/DB_PASSWORD` (letters and digits, `openssl rand -hex 24`), `/houseapp/JWT_SECRET`
   (`openssl rand -hex 32`), `/houseapp/AI_VISION_API_KEY` (Groq), `/houseapp/SEGMENTER_TOKEN`
   (same value on both machines), and `/houseapp/GHCR_TOKEN` (a read-packages token, if the images are private).
7. Your rates and GST rates when you have them (until then the catalogue shows "sample value").

## First-time steps (when the machines exist)

1. From your computer: `aws s3 sync infra s3://BUCKET/infra --exclude "rehearse*"`.
2. On each machine, in a Session Manager session, as root:
   `aws s3 cp s3://BUCKET/infra/bootstrap.sh . && bash bootstrap.sh app s3://BUCKET/infra` (or `segmenter`).
3. Edit `/opt/houseapp/app.env` (bucket, domain, image names, segmenter address) on the app machine, or
   `segmenter.env` on the other.
4. Run the build workflow on GitHub (Actions, Build images, Run workflow); note the 12-character tag it prints.
5. Segmenter machine: `/opt/houseapp/deploy.sh <tag>`. App machine: `/opt/houseapp/scripts/deploy.sh <tag>`.
6. Make yourself an administrator: set `ADMIN_EMAILS` in `app.env` before the first sign-up, or run
   `docker compose exec api python -m app.cli create-admin <email>` in `/opt/houseapp`.
7. Run `scripts/restore-drill.sh latest` once: a backup that was never restored is not a backup.

Day-to-day operation (releases, rollback, backups, rebuilding the host, keys): `docs/operations.md`.
