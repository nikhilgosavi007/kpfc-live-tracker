-- name: UpsertUser :exec
INSERT INTO users (username, password_hash) VALUES ($1, $2)
ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash;

-- name: DeleteOtherUsers :exec
DELETE FROM users WHERE username <> $1;

-- name: GetUser :one
SELECT * FROM users WHERE username = $1;

-- name: ListTournaments :many
SELECT * FROM tournaments ORDER BY id;

-- name: GetTournament :one
SELECT * FROM tournaments WHERE slug = $1;

-- name: InsertTournament :one
INSERT INTO tournaments (slug, name, date, venue, timezone, is_public)
VALUES ($1, $2, $3, $4, $5, $6) RETURNING *;

-- name: InsertTeam :one
INSERT INTO teams (tournament_id, code, name, jersey_color, color_hex, sort_order)
VALUES ($1, $2, $3, $4, $5, $6) RETURNING id;

-- name: ListTeams :many
SELECT * FROM teams WHERE tournament_id = $1 ORDER BY sort_order;

-- name: GetTeam :one
SELECT * FROM teams WHERE id = $1;

-- name: UpdateTeamName :exec
UPDATE teams SET name = $2 WHERE id = $1;

-- name: InsertPlayer :one
INSERT INTO players (team_id, name, is_captain, added_on_match_day, sort_order)
VALUES ($1, $2, $3, $4, $5) RETURNING *;

-- name: ListPlayers :many
SELECT p.* FROM players p JOIN teams t ON t.id = p.team_id
WHERE t.tournament_id = $1 ORDER BY t.sort_order, p.is_captain DESC, p.sort_order, p.id;

-- name: GetPlayer :one
SELECT * FROM players WHERE id = $1;

-- name: UpdatePlayerName :exec
UPDATE players SET name = $2, updated_at = now() WHERE id = $1;

-- name: SetCaptain :exec
UPDATE players SET is_captain = (id = sqlc.arg(player_id)::bigint), updated_at = now()
WHERE team_id = sqlc.arg(team_id);

-- name: InsertMatch :exec
INSERT INTO matches (tournament_id, number, stage, round, home_slot, away_slot, home_team_id, away_team_id,
    scheduled_start, scheduled_end, periods, period_seconds, break_seconds)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13);

-- name: ListMatches :many
SELECT * FROM matches WHERE tournament_id = $1 ORDER BY number;

-- name: LockMatch :one
SELECT * FROM matches WHERE id = $1 FOR UPDATE;

-- name: LockTournament :one
SELECT * FROM tournaments WHERE id = $1 FOR UPDATE;

-- name: SetMatchStatus :exec
UPDATE matches SET status = $2, confirmed_at = $3, updated_at = now() WHERE id = $1;

-- name: SetMatchTeams :exec
UPDATE matches SET home_team_id = $2, away_team_id = $3, updated_at = now() WHERE id = $1;

-- name: SetMatchSchedule :exec
UPDATE matches SET scheduled_start = $2, scheduled_end = $3, updated_at = now() WHERE id = $1;

-- name: InsertClockEvent :exec
INSERT INTO clock_events (match_id, period, kind, at, actor) VALUES ($1, $2, $3, $4, $5);

-- name: ListClockEvents :many
SELECT c.* FROM clock_events c JOIN matches m ON m.id = c.match_id
WHERE m.tournament_id = $1 ORDER BY c.id;

-- name: InsertEvent :execrows
INSERT INTO match_events (id, match_id, kind, team_id, player_id, assist_player_id, goal_type, card_color,
    card_reason, period, clock_ms)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
ON CONFLICT (id) DO NOTHING;

-- name: GetEvent :one
SELECT * FROM match_events WHERE id = $1;

-- name: UpdateEvent :exec
UPDATE match_events SET player_id = $2, assist_player_id = $3, goal_type = $4, card_color = $5,
    card_reason = $6, period = $7, clock_ms = $8, updated_at = now()
WHERE id = $1;

-- name: VoidEvent :exec
UPDATE match_events SET voided_at = now(), void_reason = $2, updated_at = now() WHERE id = $1;

-- name: ListEvents :many
SELECT e.* FROM match_events e JOIN matches m ON m.id = e.match_id
WHERE m.tournament_id = $1 AND e.voided_at IS NULL
ORDER BY e.match_id, e.period, e.clock_ms, e.created_at;

-- name: UpsertShootout :exec
INSERT INTO shootouts (match_id, home_score, away_score) VALUES ($1, $2, $3)
ON CONFLICT (match_id) DO UPDATE SET home_score = EXCLUDED.home_score, away_score = EXCLUDED.away_score;

-- name: ListShootouts :many
SELECT s.* FROM shootouts s JOIN matches m ON m.id = s.match_id WHERE m.tournament_id = $1;

-- name: UpsertOverride :exec
INSERT INTO standing_overrides (tournament_id, team_id, rank_bonus) VALUES ($1, $2, $3)
ON CONFLICT (tournament_id, team_id) DO UPDATE SET rank_bonus = EXCLUDED.rank_bonus;

-- name: ListOverrides :many
SELECT * FROM standing_overrides WHERE tournament_id = $1;

-- name: InsertAudit :exec
INSERT INTO audit_log (actor, action, entity, entity_id, before, after, reason)
VALUES ($1, $2, $3, $4, $5, $6, $7);

-- name: DeleteRehearsal :exec
DELETE FROM tournaments WHERE slug = 'rehearsal' AND NOT is_public;

-- name: DeleteRehearsalMatches :exec
DELETE FROM matches WHERE tournament_id IN (SELECT id FROM tournaments WHERE slug = 'rehearsal' AND NOT is_public);

-- name: ClearEvents :execrows
DELETE FROM match_events WHERE match_id = ANY(sqlc.arg(ids)::bigint[]);

-- name: ClearClock :exec
DELETE FROM clock_events WHERE match_id = ANY(sqlc.arg(ids)::bigint[]);

-- name: ClearShootouts :exec
DELETE FROM shootouts WHERE match_id = ANY(sqlc.arg(ids)::bigint[]);

-- name: ClearOverrides :exec
DELETE FROM standing_overrides WHERE tournament_id = $1;

-- name: UnplayMatches :exec
UPDATE matches SET status = 'scheduled', confirmed_at = NULL, updated_at = now(),
    home_team_id = CASE WHEN stage = 'league' THEN home_team_id END,
    away_team_id = CASE WHEN stage = 'league' THEN away_team_id END
WHERE id = ANY(sqlc.arg(ids)::bigint[]);
