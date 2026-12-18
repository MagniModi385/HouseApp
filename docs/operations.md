# Operations

For the two-machine setup in `docs/deployment.md`. Commands run in `/opt/houseapp` on the app machine
(through a Session Manager session). Written for development use by one person: no load targets,
guardrails first. The same scripts run in the local rehearsal (`infra/rehearse.sh`).

## Targets

- **Data loss at most 24 hours** (RPO): a nightly dump, 03:00 India time, kept 3 on the machine and 30 days in S3.
- **Back in about 1 hour** (RTO): a new machine, `bootstrap.sh`, `deploy.sh <tag>`, `restore-drill.sh`-style restore of the newest dump.
- Photos, renders and reports live in S3 (versioning on), so they survive the machine.

## Deploy a release

`scripts/deploy.sh <tag>` does, in order: secrets from SSM, a `pre-deploy` dump, pull the images (a
failed pull changes nothing), migrations, start, wait for healthy, check `/ready` through Caddy.
If any step after the pull fails it starts the previous tag again and exits with an error. Expect a
few seconds of downtime (a minute if it has to roll back). Migrations must keep working with the
previous release (add first, remove in a later release), so a rollback never needs a database downgrade.

## Roll back

`scripts/rollback.sh` returns to the previous release (its images are kept on the machine). Database
changes made by the newer release stay, which is safe only because of the rule above.

## Backups and restore

- `scripts/backup.sh [label]`: `pg_dump -Fc` to `/opt/houseapp/backups/`, copied to `BACKUP_S3_URI` when set.
- `scripts/restore-drill.sh <file | s3://… | latest>`: restores into a throw-away Postgres, prints counts and the
  migration version, and with `IMAGE=<backend image:tag>` checks that the app agrees. Run it after the first
  deploy and about monthly.
- **Real restore** (the live database is damaged): stop `api` and `worker`, drop and recreate the
  database in the `db` container, `pg_restore -U houseapp -d houseapp --no-owner` the dump through
  `docker exec -i`, start `api` and `worker`.

## Rebuild the machine

New instance with the same role and Elastic IP, `bootstrap.sh app …`, `deploy.sh <tag>` (an empty database
is created by the migrations), then restore the newest dump as above.

## Logs, disk, memory

`docker compose logs -f api worker`; logs rotate (10 MB × 3 per container). Check `df -h` and
`docker stats`; the limits are api 768 MB, worker 1.5 GB, database 1 GB, Caddy 128 MB, plus 2 GB of swap.
Old images are removed after each deploy except the previous release.

## Rotate a secret

Change the SSM value, then `scripts/deploy.sh <current tag>` (it rewrites `.env` and restarts). Changing
`JWT_SECRET` signs everyone out; changing `SEGMENTER_TOKEN` must be done on both machines. The
photo-check key is the same: change it in SSM and redeploy. Never put a value in git, a chat or a command line.

## Cost (rough; check current AWS prices)

Two 2 vCPU / 4 GB machines running all day cost on the order of 60 to 70 US dollars a month, plus disks, two
public addresses and S3. Stopping the segmenter machine when you are not using "Outline with help" saves
about half of that (the app then says the helper is unavailable).

## Monitoring (minimum for now)

`/ready` answers 200 only when the database and storage work: point any free uptime checker at it. Set an
AWS Budgets alarm. CloudWatch agent, disk and memory alarms are optional later steps (plan P13.6).
