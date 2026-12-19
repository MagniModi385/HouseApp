# Hosting Rennovate on a Mac (home network)

Written for the owner. The application runs in Docker Desktop on one Mac and is opened from any
computer or phone on the same network. Set up on 2026-12-19 on an Apple M3 Mac (16 GB) at
`~/houseproject` and checked from a Windows PC with the browser scripts (sign up, upload, outline with
help, measure, materials, preview, estimate, PDF).

## What runs

| Part | How | Address |
|---|---|---|
| The web app (Caddy) | Docker | `http://<the Mac's address>:8088` |
| API, worker, database | Docker (database is not reachable from outside) | inside Docker |
| Photo and render storage | Docker (RustFS, S3 compatible) | inside Docker; the site serves the files at `/files/…` (port 9100 is still published but not needed) |
| Click-or-box outlining (SAM 2.1) and "Find the parts for me" (OWLv2, Grounding DINO, Mask2Former, SAM 2.1) | Docker, on the CPU; about 20 seconds a photo | inside Docker |

It is a Docker project called `houseapp-mac` with its own volumes (`houseapp_mac_*`), so other Docker
projects on the Mac are not touched. Folder layout on the Mac:

```
~/houseproject/HouseApp   the project files
~/houseproject/run/app    the settings (.env, secret, root-only), backups, and which build is live
```

## First-time set-up

1. Docker Desktop installed and **running** (whale icon in the menu bar says "running"). In Settings, tick
   "Start Docker Desktop when you sign in" so it comes back after a restart.
2. Copy the project into `~/houseproject/HouseApp` (git clone, or a copy from another computer).
3. In Terminal: `cd ~/houseproject/HouseApp && infra/mac/setup.sh up`. The first run builds three images and takes
   10 to 20 minutes; it prints the address when it is done.
4. Open the address from another computer. Register an account; make yourself an administrator with
   `infra/mac/setup.sh admin you@example.com`.

## How it runs on the Mac (in short)

- **Docker Desktop** runs six containers in one project called `houseapp-mac`: `caddy` (serves the web app on port 8088 and sends `/api` to the API),
  `api` and `worker` (the same backend image), `db` (PostgreSQL 16), `s3` (RustFS, the photo and render storage; reached through the site at `/files`) and
  `segmenter` (SAM 2.1 and the part finder: OWLv2, Grounding DINO, Mask2Former). Everything restarts by itself after a reboot because
  the containers are set to `restart: unless-stopped`, provided Docker Desktop starts at login.
- The **models run on the Mac's CPU inside the `segmenter` container** (about 20 s a photo). They are downloaded once into the volume
  `houseapp_mac_segmenter_cache`. Only the photo check goes to the internet (Groq).
- Settings and secrets live in `~/houseproject/run/app/.env`; the walkthrough video is in `~/houseproject/run/media/` and is served at `/media/`.
- A login item keeps the Mac awake while plugged in (see below).

## Start by itself when the Mac user logs in

```bash
~/houseproject/HouseApp/infra/mac/setup.sh autostart on      # off to remove it, status to look
```

This installs a login item (`~/Library/LaunchAgents/com.houseapp.autostart.plist`) that runs `start-houseapp.sh --public` at every login: it opens Docker Desktop,
starts everything, waits for the models and opens the ngrok link. The log is `~/houseproject/run/autostart.log` and the link of the day is written to
`~/houseproject/run/public-link.txt`. It runs **when the user logs in, not when the Mac is powered on**: with FileVault on, someone must type the password at the
start-up screen first (or turn auto-login on, which FileVault does not allow). The link changes at every login unless a domain is reserved (`NGROK_DOMAIN`).

## One command to bring everything up

```bash
bash ~/houseproject/start-houseapp.sh
```

It opens Docker Desktop if it is not running, starts every container (nothing is rebuilt), waits until the models are loaded, keeps the Mac awake
and prints the address. Use it after a restart of the Mac. `infra/mac/setup.sh update` is for a new version of the code, and `infra/mac/setup.sh down` stops it all.

## A link anyone can open (ngrok)

```bash
bash ~/houseproject/start-houseapp.sh --public     # or, when it is already running:  HouseApp/infra/mac/setup.sh public
```

It prints something like `https://xxxx.ngrok-free.app`. Anyone with that link can use the whole site from anywhere. `setup.sh unpublic` closes it.

- ngrok must be signed in on the Mac (it already is). It needs agent version 3.31 or newer, so a current copy is kept in `~/houseproject/bin/ngrok` and used first.
- A free ngrok link **changes every time it is opened** and shows each new visitor a one-time "visit site" page. For a fixed address, reserve a free domain in
  the ngrok dashboard and put `NGROK_DOMAIN=<name>.ngrok-free.app` in `~/houseproject/run/app/.env`.
- Photos and renders are now served through the site itself (`/files/...`, signed and short-lived), so the one link is enough; nothing else is opened on the network.
- **Be aware:** anyone can register, upload photos, use the photo check (Groq's free daily limit is shared by everybody) and make the Mac's CPU work (about 20 s per
  Find the parts). Per-person limits exist (Settings, administrators). Do not put real customers' photos or details in it, and close the link when you are not testing.
  The page the link serves is the same plain-http app; ngrok adds the https in front.

## Everyday commands (run in `~/houseproject/HouseApp`)

| Command | What it does |
|---|---|
| `infra/mac/setup.sh public` / `unpublic` | open / close the ngrok link |
| `infra/mac/setup.sh start` | bring everything up again without rebuilding (same as the start script) |
| `infra/mac/setup.sh status` | what is running, which build, the address |
| `infra/mac/setup.sh update` | rebuild from the files in the folder and switch to the new build; if the new build does not become healthy it returns to the old one by itself |
| `infra/mac/setup.sh rollback` | go back to the previous build |
| `infra/mac/setup.sh backup` | a database dump in `~/houseproject/run/app/backups` |
| `infra/mac/setup.sh logs api` | follow a service's log (`api`, `worker`, `caddy`, `db`, `s3`, `segmenter`) |
| `infra/mac/setup.sh down` | stop everything (data stays) |
| `infra/mac/setup.sh purge` | stop and delete **all** data of this project |

## Things that matter on a Mac

- **Keep the Mac awake.** If it sleeps, the app stops answering. System Settings > Energy (or Battery): prevent
  automatic sleeping when the display is off, or run `caffeinate -s` in a Terminal window.
- **Fix its address.** The settings remember the address the Mac had at set-up. If your router gives it a new one,
  run `setup.sh update` (it rewrites the links) or reserve a fixed address for the Mac in the router.
- **The page is plain http**, because there is no domain name. That is fine on a home network. It means the sign-in
  cookie is not the "secure only" kind (`COOKIE_SECURE=false`), and the app avoids browser features that only exist on
  https pages (an id generator needed a fallback for this).
- **Photo check.** `setup.sh up` starts with the stand-in that accepts every photo. On this Mac the real check (Groq) is on:
  the lines are in `~/houseproject/run/app/.env` (root-only file), with the owner's key copied from the development machine. To change
  it, edit that file and run `setup.sh update`. Use test photos only on the free tier.
- **Awake.** This Mac is a laptop that sleeps after one minute by default. A user-level login item
  (`~/Library/LaunchAgents/com.houseapp.caffeinate.plist`, runs `caffeinate -s`) keeps it awake while plugged in; leave the lid open. Remove it with
  `launchctl unload ~/Library/LaunchAgents/com.houseapp.caffeinate.plist` and delete the file.
- **Memory.** Docker Desktop has 8 GB by default (of 16 GB); everything above ran in that with the part finder in use (the
  segmentation container is capped at 6 GB). The first start after an update downloads about 3 GB of models once (kept in the
  `houseapp_mac_segmenter_cache` volume) and "Find the parts for me" appears when they are loaded (a minute or two, longer the first time).
  SAM 3 (below) would run outside Docker.
- **Data.** Accounts and projects live in the Docker volume `houseapp_mac_pgdata`, photos in `houseapp_mac_s3data`.
  Take a `backup` before an `update` you are unsure about (an update also takes one by itself).

## Part finder and SAM 3: state on 2026-12-19

The application now finds parts with open models (no sign-up needed): checked on the Mac through the browser, about 20 s a photo. SAM 3 is
left out for now, as decided; what was prepared for it:

SAM 2.1 (what runs now) outlines a part only after a click or box and cannot say what it is. SAM 3 takes words ("window",
"door", "balcony") and outlines every match, which is what the problem statement's "identify the parts" (5.2) needs.

- Prepared on the Mac: `~/houseproject/sam3` with Python 3.12, PyTorch 2.16 (Apple GPU support available) and the
  Hugging Face `transformers` classes for SAM 3 (`Sam3Model`, `Sam3Processor`), run natively on macOS, not in Docker (Docker
  on a Mac cannot use the Mac's GPU).
- Not possible yet: the model files (`facebook/sam3`, about 3.5 GB) are gated by Meta with manual approval. Needed from
  the owner: a free Hugging Face account, an access request on https://huggingface.co/facebook/sam3 (approved by Meta, can take a
  while) and a read token, put on the Mac as `HF_TOKEN` in `~/houseproject/sam3/.env` (never in chat or git).
- Then: run it on the test photos, compare with SAM 2.1, and if it is good wire a "Find the parts for me" button to it.

## If the build hangs while downloading Python packages

On 2026-12-19 the Mac's Docker network stalled on large downloads (the host itself was fine; Docker's log
showed dropped packets). Force-quitting and reopening Docker Desktop helped, but the reliable fix was to
download the packages on the Mac itself and let the build use them. `backend/Dockerfile` and
`segmenter/Dockerfile` use any `.whl` files found in `backend/wheels` / `segmenter/wheels` instead of the
internet; an empty folder means a normal install. Download for Linux Arm, Python 3.12:

```
cd ~/houseproject/HouseApp/backend
python3 print_requirements.py > /tmp/req.txt   # needs Python 3.11+; or copy the list from pyproject.toml
python3 -m pip download -r /tmp/req.txt setuptools --only-binary=:all: --python-version 3.12 \
  --implementation cp --abi cp312 --platform manylinux2014_aarch64 --platform manylinux_2_17_aarch64 \
  --platform manylinux_2_28_aarch64 --platform manylinux_2_34_aarch64 --platform any -d wheels
```

For the segmenter, first download `torch torchvision` with `--index-url https://download.pytorch.org/whl/cpu`
and the same flags, then `-r requirements.txt --find-links wheels`. The `.whl` files are git-ignored. In zsh,
write `${=P}` if you keep the flags in a variable.
