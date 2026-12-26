# KPFC Live Tracker — Plan

Live scores, standings and stats for the one-day KPFC football tournament
(27 Dec 2026, Kashish Park Football Turf). Organisers record match data from a
phone; everyone else follows along on a public site.

Source documents: `Tournament Rules.pdf`, `Match Timings & Schedule.pdf`,
`Team Info.pdf`, `Points Table.pdf`. They are kept out of the repo because they
hold phone numbers and personal metadata.

---

## 1. Tournament facts (from the PDFs)

- **Date / venue:** 27 Dec 2026, Kashish Park Football Turf, single ground.
  Reporting 7:00, first kick-off 7:30. Timezone `Asia/Kolkata`.
- **Teams (4):**

  | Code | Team        | Captain        | Jersey |
  |------|-------------|----------------|--------|
  | A    | Winner FC   | Amay Kekan     | Black  |
  | B    | Team Blue   | Kunal Nikam    | Blue   |
  | C    | Maverick FC | Harshal Sawant | Red    |
  | D    | Team White  | Atharva Kanhere| White  |

  7 players each (see Team Info). Display format: **"Maverick FC (Harshal)"**.
  Phone numbers are **never** stored in the app.
- **League:** double round-robin, 12 matches × 10 min (1 period, no half-time),
  7:30–10:25. Six **rounds** of two matches, each team plays once per round:
  R1 = M1–2, R2 = M3–4, R3 = M5–6, R4 = M7–8, R5 = M9–10, R6 = M11–12.
  Each match has a **Gym end** team and a **Tower end** team.
- **Knockout (top 3, per schedule PDF — overrides rule 10):**
  - M13 SF1: 1st vs 2nd — 2 × 7 min, 1 min break, 10:45–11:00
  - M14 SF2: SF1 loser vs 3rd — 2 × 7 min, 1 min break, 11:15–11:30
  - M15 Final: SF1 winner vs SF2 winner — 2 × 10 min, 2 min break, 11:45–12:07
- **Points:** W 3 / D 1 / L 0.
- **Tiebreakers:** GD → GF → head-to-head → manual "decided by shootout".
  Head-to-head among 3+ teams = mini-table of matches between tied teams
  (points → GD → GF), then manual shootout override.
- **Cards:** yellow = warning; 2 yellows = red; red = off + suspended for the
  team's next match.
- **Knockout draws:** decided by shootout (final: 3 each then sudden death; SF
  treated the same).

## 2. Decisions log

| # | Decision |
|---|----------|
| Format | Top 3 + page-playoff knockout (schedule PDF wins over rules PDF) |
| Entry | Login-protected organiser area, used from a phone, live tap-per-event + "Confirm full-time" |
| Auth | Single admin account; credentials from env (bcrypt hash); 24 h signed session cookie; login rate-limit; `users` table exists for future roles |
| Stack | Go (chi, pgx, sqlc, goose) + Postgres + React/TS (Vite, TanStack Query, Tailwind, Framer Motion) |
| Ship | One Go binary serves API + built React app |
| Hosting | Spare Linux box, Docker Compose, public via **Tailscale Funnel** (`*.ts.net`) installed on the host, so it survives reboots |
| Backups | Hourly `pg_dump`, no automatic removal, local directory (mountable to USB later) + admin JSON/CSV export |
| Refresh | Public polls every 5 s while a match is live, 30 s otherwise; clock ticks client-side between polls |
| Offline | Not needed (organiser has good internet); events still carry client UUIDs for idempotency |
| Clock | Server-authoritative, counts up, periods per stage, start/stop/reset (stop & reset confirm), auto-recorded extra time |
| Corrections | Events editable/deletable (soft delete), undo snackbar, confirmed matches reopenable with reason, full audit log |
| Live table | Includes in-progress match as provisional; bracket uses confirmed results only |
| Admin edits | Players (add/rename), team name/captain, kick-off times, match events. **No** fixture create/delete |
| Rehearsal | Separate hidden "rehearsal" tournament in the same DB |
| Sharing | Not built. Routes are deep-linkable by nature, nothing more |
| Theme | Dark "stadium" first, light toggle (P2); jersey colour badges (outlined for Black/White) |

## 3. Data model (Postgres)

Everything derived (standings, bracket, stats, suspensions) is **computed**, never stored.

```
users(id, username UNIQUE, password_hash, role, created_at)

tournaments(id, slug UNIQUE, name, date, venue, timezone, is_public, created_at)

teams(id, tournament_id, code, name, jersey_color, color_hex, sort_order)
players(id, team_id, name, is_captain, added_on_match_day, created_at, updated_at)

matches(
  id, tournament_id, number, stage            -- league | sf1 | sf2 | final
  round NULL,                                 -- 1..6 for league
  home_slot, away_slot,                       -- 'team:A' | 'league:1' | 'winner:13' | 'loser:13'
  home_team_id NULL, away_team_id NULL,       -- resolved when known (league: always)
  home_end, away_end,                         -- 'Gym' | 'Tower'
  scheduled_start, scheduled_end,
  periods, period_seconds, break_seconds,
  status,                                     -- scheduled | live | break | ended | confirmed
  confirmed_at NULL
)

clock_events(id, match_id, period, kind, at, actor)
  -- kind: start | stop | reset | end_period ; clock state is a fold over these

match_events(
  id UUID (client-generated → idempotent),
  match_id, kind,                             -- goal | card
  team_id,                                    -- goal: team credited; card: offender's team
  player_id NULL,                             -- NULL = "Unknown player"
  assist_player_id NULL,
  goal_type NULL,                             -- open_play | corner | penalty | own_goal
  card_color NULL, card_reason NULL,          -- yellow | red ; rough | dissent | unsporting | violence | abuse
  period, clock_ms,                           -- snapshot of match clock at entry
  created_at, updated_at, voided_at NULL, void_reason NULL
)

shootouts(match_id PK, home_score, away_score)          -- knockout draws
standing_overrides(tournament_id, team_id, rank_bonus)   -- "decided by shootout" for unresolved league ties

audit_log(id, at, actor, action, entity, entity_id, before JSONB, after JSONB, reason)

-- Reserved for P2 (tables created now, no UI yet):
appearances(match_id, player_id)
match_notes(match_id, body)
player_of_match(match_id, player_id)
```

Own goal: `team_id` is the team that **benefits**; `player_id` is the player
(from the other team) who put it in. Excluded from Golden Boot.

## 4. Domain logic (pure Go, `server/internal/domain`, fully unit-tested)

- `Clock(events, now) → {period, elapsed, running, inExtra, extra}`
- `Score(match, events)`; `Result(match)` incl. shootout
- `Standings(matches, events, overrides, upToRound?, includeLive)` with tiebreakers
- `ResolveSlots(matches, standings)` → bracket (confirmed results only; "currently X" hint)
- `Suspensions(matches, events)` → players banned for their team's next match
- `Stats` → scorers, assists, cards, clean sheets, form, H2H, fair-play, awards

## 5. API

Public (no auth):
- `GET /api/t/{slug}` — one snapshot: tournament, teams, players, matches
  (score, status, clock state, events), standings (live + per-round),
  bracket, stats, suspensions, `serverNow`. Gzipped; no ETag, because `serverNow` changes every time.
- `GET /healthz`

Admin (session cookie):
- `POST /api/admin/login`, `POST /api/admin/logout`, `GET /api/admin/me`
- `POST /api/admin/matches/{id}/clock` `{action: start|stop|reset|end_period, agoMs}`
- `POST /api/admin/matches/{id}/events` (UUID id), `PATCH|DELETE /api/admin/events/{id}`
- `POST /api/admin/matches/{id}/shootout`
- `POST /api/admin/matches/{id}/confirm`, `POST /api/admin/matches/{id}/reopen {reason}`
- `PATCH /api/admin/matches/{id}` (scheduled time)
- `POST /api/admin/teams/{id}/players`, `PATCH /api/admin/players/{id}`, `PATCH /api/admin/teams/{id}`
- `PUT /api/admin/t/{slug}/tiebreak`
- `GET /api/admin/t/{slug}/export.json`, `GET /api/admin/t/{slug}/export.csv`

## 6. Frontend

Public — bottom tab bar: **Live · Matches · Table · Knockout · Teams · More** (Stats, Rules).
- Live: current match (score, ticking clock, `+0:23` amber extra time, HT
  countdown, PAUSED, FT), goal timeline + flash animation; Next up (time,
  ends, suspended players); last result.
- Matches: by Round 1–6 + Knockout; match detail page.
- Table: live/provisional standings, round selector (after R1…R6), form,
  qualification line (top 3).
- Bracket: SF1 → SF2 → Final with "currently X" placeholders.
- Stale-data banner ("Last updated 40s ago", "Reconnecting…"); never blank.

Admin — `/admin`:
- Match list (current/next pinned).
- Pre-match: teams, ends, suspended players, **Kick off**.
- Live console: huge clock, Stop/Reset (confirm dialogs), score, per-team
  **GOAL** / **CARD** buttons → bottom sheet with player tiles (captain first,
  Unknown, + Add player). Tap player = saved (2 taps); optional goal type /
  assist / card reason chips linger ~4 s. Undo snackbar 5 s. Timeline with ✎.
  Vibrate + beep at regulation end; break countdown; screen wake lock.
- End half / End match → full-time review → (shootout if knockout draw) →
  **Confirm result** → auto-advance to next match.
- Reopen (reason required; warns if it would change qualification after SFs began).
- Blocking red banner on failed save.

## 7. Repo layout

```
kpfc-live-tracker/
  docs/        PDFs + this plan
  server/      Go module (cmd/server, internal/{domain,store,httpapi,seed}, migrations, queries)
  web/         Vite React TS app
  deploy/      docker-compose.yml, Dockerfile, setup.sh, backup.sh, rehearsal.mjs, README.md
```

Compose services: `postgres`, `app`, `backup`. All `restart: unless-stopped`. Tailscale runs on the host.
Networks: `kpfc-web` (app) and `kpfc-data` (internal: app, postgres, backup). Commands live in the root `Makefile`.

## 8. Build priority

- **P0 (must exist by 7:00 on 27 Dec):** seed from PDFs, admin login, match
  console (clock, goals, cards, end/confirm, shootout), public Live / Matches /
  Table / Bracket, Compose + Funnel + backups, domain tests, scripted rehearsal.
- **P1:** Stats, Teams, Rules pages, round-snapshot selector, reopen flow,
  player/team editing, export.
- **P2:** light theme toggle, animation polish, kick-by-kick shootout,
  appearances, Player of the Match, notes, logo.

## 9. Verification

- Go unit tests: standings + every tiebreaker, round snapshots, suspensions,
  slot resolution incl. shootouts, clock/extra time.
- Scripted rehearsal: plays all 15 matches through the API on the rehearsal tournament.
- Manual run on a real phone through the Funnel URL.
