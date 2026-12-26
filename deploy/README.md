# Running KPFC live on the Linux machine

Needs Docker with Compose v2.

## 1. Copy the project over (from the Mac)

    rsync -av --exclude node_modules --exclude dist --exclude .env --exclude backups \
      ~/Desktop/Learn/kpfc-live-tracker/ USER@LINUX-BOX:kpfc-live-tracker/

## 2. Start it (on the Linux machine)

    cd kpfc-live-tracker/deploy
    ./setup.sh
    sudo systemctl enable docker      # start again after a reboot

It asks for the organiser's username and password. Run it again after code
changes; data and login are kept.

## 3. Put it on the internet

    curl -fsSL https://tailscale.com/install.sh | sh
    sudo tailscale up --hostname kpfc      # opens a login link
    sudo tailscale funnel --bg 8080        # may show a link to allow Funnel; open it, then rerun
    tailscale funnel status                # shows the public address

The first visit can take a minute while the certificate is issued. Open the
address on a phone with Wi-Fi off. Funnel comes back by itself after a reboot.

Also turn off sleep on the machine:

    sudo systemctl mask sleep.target suspend.target hibernate.target

## Addresses

| What | Where |
|---|---|
| Public site | `/` |
| Organiser | `/admin` |
| Practice copy (organisers only) | `/rehearsal/admin` |

## Everyday commands (in `deploy/`)

    docker compose ps
    docker compose logs -f app
    docker compose run --rm app reset-rehearsal     # clear the practice copy

To change the login, make a new hash, put it in `.env` as `ADMIN_PASSWORD_HASH`
(keep the single quotes), then run `docker compose up -d`. This logs everyone out.

    docker compose run --rm -T app hash-password <<< 'new password'

## Backups

Every hour into `deploy/backups/`. Nothing is removed automatically; the files
are tiny. For a USB stick, set `BACKUP_DIR=/path/to/stick` in `.env` and run
`docker compose up -d`.

Restore (replaces the current data):

    docker compose stop app
    docker compose exec -T postgres pg_restore -U kpfc -d kpfc --clean --if-exists < backups/FILE.dump
    docker compose start app

## Automated rehearsal

Plays all 15 matches through the API on the practice copy. Needs Node 22.

    docker compose run --rm app reset-rehearsal
    BASE=http://localhost:8080 ADMIN_USERNAME=... ADMIN_PASSWORD=... node rehearsal.mjs
