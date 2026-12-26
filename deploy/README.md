# Running KPFC live on the Linux machine

Needs Docker with Compose v2, plus `make` and `git`.

## 1. Get it and start it

    git clone https://github.com/nikhilgosavi007/kpfc-live-tracker.git
    cd kpfc-live-tracker
    make setup

The first run asks for the organiser's username and password. It then picks a
free port, starting at 8765, and remembers it in `deploy/.env`.

So that it survives a reboot and never sleeps:

    sudo systemctl enable docker
    sudo systemctl mask sleep.target suspend.target hibernate.target

## 2. Put it on the internet

    curl -fsSL https://tailscale.com/install.sh | sh
    sudo tailscale up --hostname kpfc      # opens a login link
    make funnel                            # prints the public address

If `make funnel` shows a link to allow Funnel, open it, then run it again. The
first visit can take a minute while the certificate is issued. Open the address
on a phone with Wi-Fi off. Funnel comes back by itself after a reboot.

## Addresses

| What | Where |
|---|---|
| Public site | `/` |
| Organiser | `/admin` |
| Practice copy (organisers only) | `/rehearsal/admin` |

## Commands

Run `make` to list them all. The ones you'll need most:

| Command | What it does |
|---|---|
| `make update` | latest code from GitHub, rebuilt; data and login are kept |
| `make status` / `make logs` | is it healthy, and what is it doing |
| `make port N=9000` | move to another port, then `make funnel` again |
| `make password` | change the organiser login |
| `make backup` | back up right now |
| `make restore FILE=...` | go back to a backup |
| `make reset-match N=1` | set one real match back to not started |
| `make reset-matches` | set every real match back to not started |
| `make practice-reset` | clear the practice copy |

## Networks and ports

- `kpfc-web`: the app only.
- `kpfc-data`: the app, database and backup. Internal, so it has no route to the
  internet, and the database publishes no port.

Nothing uses Docker's shared default bridge. The only published port is the
app's, on `127.0.0.1`, so other devices reach it through Tailscale only.

## Backups

Every hour into `deploy/backups/`. Nothing is removed automatically; the files
are tiny. For a USB stick, set `BACKUP_DIR=/path/to/stick` in `deploy/.env` and
run `make start`.
