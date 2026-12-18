# infra

Deployment files for the two-machine setup (see `docs/deployment.md` and `docs/operations.md`).

| Path | What |
|---|---|
| `rehearse.sh`, `rehearse-release-test.sh` | The production setup on this computer (try everything here first) |
| `app-box/` | The app machine: production compose, Caddyfile, web image, scripts (deploy, rollback, backup, restore drill, secrets) |
| `segmenter-box/` | The segmentation machine: compose and deploy script |
| `iam/` | Role policies, S3 lifecycle rule (replace the BUCKET_NAME, REGION and ACCOUNT_ID placeholders) |
| `bootstrap.sh` | One-time set-up of a fresh EC2 machine (not yet run on AWS) |

Nothing here holds a secret; secrets come from SSM Parameter Store at deploy time.
