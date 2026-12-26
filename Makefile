# KPFC live. Run `make` to see every command.
COMPOSE := docker compose --project-directory deploy -f deploy/docker-compose.yml
PORT = $(shell sed -n 's/^PORT=//p' deploy/.env 2>/dev/null | tail -1)

.DEFAULT_GOAL := help
.PHONY: help setup update start stop restart status logs port password \
	funnel funnel-off backup backups restore reset-match reset-matches practice-reset rehearse db test

help: ## Show this list
	@awk -F ':.*## ' '/^[a-z-]+:.*## /{printf "  make %-16s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

setup: ## First start, or rebuild after code changes (keeps data and login)
	@./deploy/setup.sh

update: ## Get the latest code from GitHub, then rebuild
	git pull --ff-only
	@./deploy/setup.sh

start: ## Start everything
	$(COMPOSE) up -d --wait

stop: ## Stop everything (data is kept)
	$(COMPOSE) stop

restart: ## Restart the app only
	$(COMPOSE) restart app

status: ## Show containers, address and health
	@$(COMPOSE) ps
	@echo "http://localhost:$(PORT)"
	@curl -fsS http://localhost:$(PORT)/healthz

logs: ## Follow the app's log (Ctrl+C to leave)
	$(COMPOSE) logs -f --tail 100 app

port: ## Use another port: make port N=8765
	@./deploy/setup.sh port "$(N)"

password: ## Change the organiser login (logs everyone out)
	@./deploy/setup.sh password

funnel: ## Put the site on the internet with Tailscale
	@test -n "$(PORT)" || { echo "Run make setup first."; exit 1; }
	@curl -fsS http://localhost:$(PORT)/healthz >/dev/null || { echo "The app isn't answering on port $(PORT)."; exit 1; }
	sudo tailscale funnel --bg $(PORT)
	tailscale funnel status

funnel-off: ## Take the site off the internet
	sudo tailscale funnel --https=443 off

backup: ## Make a backup right now
	@$(COMPOSE) exec -T backup sh -c 'f=/backups/manual-$$(date -u +%Y%m%d-%H%M%S).dump; pg_dump -Fc -f $$f && echo "saved deploy$$f"'

backups: ## List backups, newest first
	@ls -lt deploy/backups

restore: ## Replace all data with a backup: make restore FILE=deploy/backups/x.dump
	@test -f "$(FILE)" || { echo "Give a backup: make restore FILE=deploy/backups/x.dump"; exit 1; }
	@printf 'This replaces ALL current data with %s. Type yes to go on: ' "$(FILE)"; read -r a; [ "$$a" = yes ]
	@$(MAKE) --no-print-directory backup
	$(COMPOSE) stop app
	$(COMPOSE) exec -T postgres pg_restore -U kpfc -d kpfc --clean --if-exists --single-transaction < "$(FILE)"; \
		code=$$?; $(COMPOSE) up -d --wait; exit $$code

reset-match: ## Set one real match back to not started: make reset-match N=1
	@test -n "$(N)" || { echo "Give a match number: make reset-match N=1"; exit 1; }
	@printf 'This removes the score, goals, cards and clock of REAL match %s. Type yes to go on: ' "$(N)"; read -r a; [ "$$a" = yes ]
	@$(MAKE) --no-print-directory backup
	@$(COMPOSE) run --rm -T app reset-match "$(N)" </dev/null

reset-matches: ## Set ALL real matches back to not started
	@printf 'This removes every score, goal, card and clock of the REAL tournament. Type yes to go on: '; read -r a; [ "$$a" = yes ]
	@$(MAKE) --no-print-directory backup
	@$(COMPOSE) run --rm -T app reset-matches </dev/null

practice-reset: ## Clear the practice copy (never touches the real tournament)
	$(COMPOSE) run --rm -T app reset-rehearsal </dev/null

rehearse: ## Play all 15 matches automatically on the practice copy (needs Node)
	@$(COMPOSE) run --rm -T app reset-rehearsal </dev/null
	@printf 'Organiser username: '; read -r u; printf 'Password: '; stty -echo 2>/dev/null; read -r p; stty echo 2>/dev/null; echo; \
		BASE=http://localhost:$(PORT) ADMIN_USERNAME="$$u" ADMIN_PASSWORD="$$p" ALLOW_STARTED=1 node deploy/rehearsal.mjs

db: ## Open the database console
	$(COMPOSE) exec postgres psql -U kpfc -d kpfc

test: ## Run the automated tests (needs Go)
	cd server && go vet ./... && go test ./...
