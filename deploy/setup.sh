#!/usr/bin/env bash
# First run: asks for the organiser login, writes .env, builds and starts.
# Later runs: rebuilds and restarts, keeping the data and the login.
set -euo pipefail
cd "$(dirname "$0")"

mkdir -p backups
docker build -t kpfc-app -f Dockerfile ..

if [ ! -f .env ]; then
  read -rp "Organiser username: " user
  [[ "$user" =~ ^[A-Za-z0-9._-]+$ ]] || { echo "Use letters, numbers, dot, dash or underscore."; exit 1; }
  read -rsp "Organiser password (10 to 72 characters): " pass; echo
  [ "${#pass}" -ge 10 ] || { echo "Too short."; exit 1; }
  hash=$(printf '%s\n' "$pass" | docker run --rm -i kpfc-app hash-password)
  rand() { head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n'; }
  umask 077
  cat > .env <<ENV
ADMIN_USERNAME=$user
ADMIN_PASSWORD_HASH='$hash'
SESSION_SECRET=$(rand)
POSTGRES_PASSWORD=$(rand)
ENV
fi

docker compose up -d --wait
port=$(sed -n 's/^PORT=//p' .env)
echo "Running on http://localhost:${port:-8080}"
echo "To publish it: sudo tailscale funnel --bg ${port:-8080}"
