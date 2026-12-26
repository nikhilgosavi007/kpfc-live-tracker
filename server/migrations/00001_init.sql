-- +goose Up
CREATE TABLE users (
    id            BIGSERIAL PRIMARY KEY,
    username      TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role          TEXT NOT NULL DEFAULT 'admin',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE tournaments (
    id         BIGSERIAL PRIMARY KEY,
    slug       TEXT NOT NULL UNIQUE,
    name       TEXT NOT NULL,
    date       DATE NOT NULL,
    venue      TEXT NOT NULL,
    timezone   TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    is_public  BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE teams (
    id            BIGSERIAL PRIMARY KEY,
    tournament_id BIGINT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
    code          TEXT NOT NULL,
    name          TEXT NOT NULL,
    jersey_color  TEXT NOT NULL,
    color_hex     TEXT NOT NULL,
    sort_order    INT NOT NULL DEFAULT 0,
    UNIQUE (tournament_id, code)
);

CREATE TABLE players (
    id                 BIGSERIAL PRIMARY KEY,
    team_id            BIGINT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    name               TEXT NOT NULL,
    is_captain         BOOLEAN NOT NULL DEFAULT FALSE,
    added_on_match_day BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order         INT NOT NULL DEFAULT 0,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX players_team_idx ON players(team_id);

CREATE TABLE matches (
    id              BIGSERIAL PRIMARY KEY,
    tournament_id   BIGINT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
    number          INT NOT NULL,
    stage           TEXT NOT NULL CHECK (stage IN ('league','sf1','sf2','final')),
    round           INT,
    home_slot       TEXT NOT NULL,
    away_slot       TEXT NOT NULL,
    home_team_id    BIGINT REFERENCES teams(id),
    away_team_id    BIGINT REFERENCES teams(id),
    home_end        TEXT NOT NULL DEFAULT 'Gym',
    away_end        TEXT NOT NULL DEFAULT 'Tower',
    scheduled_start TIMESTAMPTZ NOT NULL,
    scheduled_end   TIMESTAMPTZ NOT NULL,
    periods         INT NOT NULL,
    period_seconds  INT NOT NULL,
    break_seconds   INT NOT NULL DEFAULT 0,
    status          TEXT NOT NULL DEFAULT 'scheduled'
                    CHECK (status IN ('scheduled','live','ended','confirmed')),
    confirmed_at    TIMESTAMPTZ,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tournament_id, number)
);

CREATE TABLE clock_events (
    id         BIGSERIAL PRIMARY KEY,
    match_id   BIGINT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
    period     INT NOT NULL,
    kind       TEXT NOT NULL CHECK (kind IN ('start','stop','reset','end_period')),
    at         TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    actor      TEXT NOT NULL
);
CREATE INDEX clock_events_match_idx ON clock_events(match_id, id);

CREATE TABLE match_events (
    id               UUID PRIMARY KEY,
    match_id         BIGINT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
    kind             TEXT NOT NULL CHECK (kind IN ('goal','card')),
    team_id          BIGINT NOT NULL REFERENCES teams(id),
    player_id        BIGINT REFERENCES players(id),
    assist_player_id BIGINT REFERENCES players(id),
    goal_type        TEXT CHECK (goal_type IN ('open_play','corner','penalty','own_goal')),
    card_color       TEXT CHECK (card_color IN ('yellow','red')),
    card_reason      TEXT CHECK (card_reason IN ('rough','dissent','unsporting','violence','abuse')),
    period           INT NOT NULL,
    clock_ms         BIGINT NOT NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    voided_at        TIMESTAMPTZ,
    void_reason      TEXT,
    CHECK ((kind = 'card') = (card_color IS NOT NULL))
);
CREATE INDEX match_events_match_idx ON match_events(match_id);

CREATE TABLE shootouts (
    match_id   BIGINT PRIMARY KEY REFERENCES matches(id) ON DELETE CASCADE,
    home_score INT NOT NULL CHECK (home_score >= 0),
    away_score INT NOT NULL CHECK (away_score >= 0),
    CHECK (home_score <> away_score)
);

CREATE TABLE standing_overrides (
    tournament_id BIGINT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
    team_id       BIGINT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    rank_bonus    INT NOT NULL DEFAULT 0,
    PRIMARY KEY (tournament_id, team_id)
);

CREATE TABLE audit_log (
    id        BIGSERIAL PRIMARY KEY,
    at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    actor     TEXT NOT NULL,
    action    TEXT NOT NULL,
    entity    TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    before    JSONB,
    after     JSONB,
    reason    TEXT
);
CREATE INDEX audit_log_entity_idx ON audit_log(entity, entity_id);

-- Reserved for P2 features (no UI yet).
CREATE TABLE appearances (
    match_id  BIGINT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
    player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    PRIMARY KEY (match_id, player_id)
);
CREATE TABLE match_notes (
    match_id BIGINT PRIMARY KEY REFERENCES matches(id) ON DELETE CASCADE,
    body     TEXT NOT NULL
);
CREATE TABLE player_of_match (
    match_id  BIGINT PRIMARY KEY REFERENCES matches(id) ON DELETE CASCADE,
    player_id BIGINT NOT NULL REFERENCES players(id)
);

-- +goose Down
DROP TABLE player_of_match, match_notes, appearances, audit_log, standing_overrides,
    shootouts, match_events, clock_events, matches, players, teams, tournaments, users;
