#!/usr/bin/env bash
# setup.sh            build and start; the first run asks for the organiser login
# setup.sh password   change the organiser login
# setup.sh port N     move to another port on this machine
set -euo pipefail
cd "$(dirname "$0")"
umask 077
FIRST_PORT=8765

get() { sed -n "s/^$1=//p" .env 2>/dev/null | tail -1; }

# put KEY VALUE: replace or add one line in .env, keeping the rest.
put() {
  touch .env
  { grep -v "^$1=" .env || true; printf '%s=%s\n' "$1" "$2"; } > .env.new
  mv .env.new .env
}

busy() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }

ask_login() {
  local user pass hash
  read -rp "Organiser username: " user
  [[ "$user" =~ ^[A-Za-z0-9._-]+$ ]] || { echo "Use letters, numbers, dot, dash or underscore."; exit 1; }
  read -rsp "Organiser password (8 to 72 characters): " pass; echo
  [ "${#pass}" -ge 8 ] || { echo "Too short. Use at least 8 characters."; exit 1; }
  hash=$(printf '%s\n' "$pass" | docker run --rm -i --network none kpfc-app hash-password)
  put ADMIN_USERNAME "$user"
  put ADMIN_PASSWORD_HASH "'$hash'"
}

random() { head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n'; }

start() {
  docker compose up -d --wait
  echo
  echo "Running on http://localhost:$(get PORT)"
  echo "Publish it with: make funnel"
}

case "${1:-}" in
  "")
    mkdir -p backups
    docker build -t kpfc-app -f Dockerfile ..
    [ -n "$(get ADMIN_PASSWORD_HASH)" ] || ask_login
    [ -n "$(get SESSION_SECRET)" ] || put SESSION_SECRET "$(random)"
    [ -n "$(get POSTGRES_PASSWORD)" ] || put POSTGRES_PASSWORD "$(random)"
    if [ -z "$(get PORT)" ]; then
      port=$FIRST_PORT
      while busy "$port"; do port=$((port + 1)); done
      put PORT "$port"
    fi
    start
    ;;
  password)
    ask_login
    start
    ;;
  port)
    [[ "${2:-}" =~ ^[0-9]+$ ]] && [ "$2" -ge 1024 ] && [ "$2" -le 65535 ] || { echo "Give a port from 1024 to 65535, for example: make port N=8765"; exit 1; }
    if [ "$2" != "$(get PORT)" ]; then
      if busy "$2"; then echo "Port $2 is already used on this machine."; exit 1; fi
      put PORT "$2"
    fi
    start
    echo "If the site was already public, run make funnel again so it follows the new port."
    ;;
  *) echo "Unknown command: $1"; exit 1 ;;
esac
