#!/usr/bin/env bash
# One-time set-up of a fresh EC2 machine. Run as root, from an AWS Systems Manager session
# (no SSH):   bootstrap.sh app|segmenter  s3://BUCKET/infra
# It installs Docker, keeps the logs small, adds a little swap, copies the deploy files from the
# bucket to /opt/houseapp and (app machine) sets the nightly database backup.
# Written for Amazon Linux 2023 and Ubuntu 24.04. Not yet run on a real machine.
set -euo pipefail
role="${1:?usage: bootstrap.sh app|segmenter s3://BUCKET/infra}"
source_uri="${2:?usage: bootstrap.sh app|segmenter s3://BUCKET/infra}"
[ "$(id -u)" = 0 ] || { echo "run as root (sudo -i)"; exit 1; }
case "$role" in app|segmenter) ;; *) echo "role must be app or segmenter"; exit 1;; esac
COMPOSE_VERSION="${COMPOSE_VERSION:-v2.32.4}"
say() { printf '\n== %s\n' "$*"; }

say "packages"
. /etc/os-release
case "$ID" in
  amzn)
    dnf install -y docker jq unzip curl
    ;;
  ubuntu)
    export DEBIAN_FRONTEND=noninteractive
    apt-get update -y
    apt-get install -y docker.io jq unzip curl ca-certificates
    ;;
  *) echo "unsupported system: $ID"; exit 1;;
esac
command -v aws >/dev/null || {
  arch="$(uname -m)"; curl -fsSL "https://awscli.amazonaws.com/awscli-exe-linux-${arch}.zip" -o /tmp/awscli.zip
  unzip -q /tmp/awscli.zip -d /tmp && /tmp/aws/install && rm -rf /tmp/aws /tmp/awscli.zip
}
if ! docker compose version >/dev/null 2>&1; then
  mkdir -p /usr/local/lib/docker/cli-plugins
  curl -fsSL "https://github.com/docker/compose/releases/download/${COMPOSE_VERSION}/docker-compose-linux-$(uname -m)" \
    -o /usr/local/lib/docker/cli-plugins/docker-compose
  chmod +x /usr/local/lib/docker/cli-plugins/docker-compose
fi

say "docker: small logs, starts at boot"
mkdir -p /etc/docker
cat > /etc/docker/daemon.json <<'JSON'
{ "log-driver": "json-file", "log-opts": { "max-size": "10m", "max-file": "3" } }
JSON
systemctl enable --now docker
systemctl restart docker

say "2 GB of swap (so a memory spike slows things down instead of killing the database)"
if ! swapon --show=NAME --noheadings | grep swapfile >/dev/null; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

say "deploy files from $source_uri"
mkdir -p /opt/houseapp
aws s3 sync "${source_uri%/}/" /opt/houseapp-infra/ --only-show-errors
if [ "$role" = app ]; then
  cp -R /opt/houseapp-infra/app-box/. /opt/houseapp/
  chmod +x /opt/houseapp/scripts/*.sh
  [ -f /opt/houseapp/app.env ] || { cp /opt/houseapp/app.env.example /opt/houseapp/app.env; echo "edit /opt/houseapp/app.env, then run scripts/deploy.sh <tag>"; }

  say "nightly database backup (03:00 India time)"
  cat > /etc/systemd/system/houseapp-backup.service <<'UNIT'
[Unit]
Description=HouseApp database backup
After=docker.service

[Service]
Type=oneshot
Environment=APP_DIR=/opt/houseapp
ExecStart=/opt/houseapp/scripts/backup.sh nightly
UNIT
  cat > /etc/systemd/system/houseapp-backup.timer <<'UNIT'
[Unit]
Description=Nightly HouseApp database backup

[Timer]
OnCalendar=*-*-* 21:30:00 UTC
Persistent=true

[Install]
WantedBy=timers.target
UNIT
  systemctl daemon-reload
  systemctl enable --now houseapp-backup.timer
else
  cp -R /opt/houseapp-infra/segmenter-box/. /opt/houseapp/
  chmod +x /opt/houseapp/deploy.sh
  [ -f /opt/houseapp/segmenter.env ] || { cp /opt/houseapp/segmenter.env.example /opt/houseapp/segmenter.env; echo "edit /opt/houseapp/segmenter.env, then run deploy.sh <tag>"; }
fi

say "done. Next: edit the .env file named above, then deploy a release."
