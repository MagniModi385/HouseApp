#!/usr/bin/env bash
# One command that brings HouseApp up on this Mac: Docker Desktop, the web app, the API, the worker, the database, the photo
# storage and the local models (SAM 2.1 and the part finder). Copy it anywhere (it finds the project by itself) and run:
#
#   bash ~/houseproject/start-houseapp.sh            (on the home network)
#   bash ~/houseproject/start-houseapp.sh --public   (also opens an ngrok link anyone on the internet can use)
#
# It does not rebuild anything: use  HouseApp/infra/mac/setup.sh update  after changing the code.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
for candidate in "$here/HouseApp" "$here/../HouseApp" "$HOME/houseproject/HouseApp"; do
  if [ -x "$candidate/infra/mac/setup.sh" ]; then exec "$candidate/infra/mac/setup.sh" start "$@"; fi
done
echo "could not find the HouseApp folder next to this script (expected ~/houseproject/HouseApp)" >&2
exit 1
