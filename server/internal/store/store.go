// Package store is the data-access layer: it opens Postgres, runs migrations
// and turns rows into domain values.
package store

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"

	"kpfc/internal/domain"
	"kpfc/internal/store/db"
	"kpfc/migrations"
)

type Store struct {
	Pool *pgxpool.Pool
	*db.Queries
}

func Open(ctx context.Context, url string) (*Store, error) {
	pool, err := pgxpool.New(ctx, url)
	if err != nil {
		return nil, err
	}
	// Postgres may still be starting after a reboot.
	for i := 0; ; i++ {
		if err = pool.Ping(ctx); err == nil {
			break
		}
		if i >= 30 {
			return nil, fmt.Errorf("postgres not reachable: %w", err)
		}
		time.Sleep(time.Second)
	}
	goose.SetBaseFS(migrations.FS)
	if err := goose.SetDialect("postgres"); err != nil {
		return nil, err
	}
	sqlDB := stdlib.OpenDBFromPool(pool)
	defer sqlDB.Close()
	if err := goose.Up(sqlDB, "."); err != nil {
		return nil, fmt.Errorf("migrate: %w", err)
	}
	return &Store{Pool: pool, Queries: db.New(pool)}, nil
}

// Tx runs fn in a transaction, committing only if it returns nil.
func (s *Store) Tx(ctx context.Context, fn func(q *db.Queries) error) error {
	return pgx.BeginFunc(ctx, s.Pool, func(tx pgx.Tx) error { return fn(s.Queries.WithTx(tx)) })
}

// ReadTx gives fn one consistent view across several queries.
func (s *Store) ReadTx(ctx context.Context, fn func(q *db.Queries) error) error {
	return pgx.BeginTxFunc(ctx, s.Pool, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly},
		func(tx pgx.Tx) error { return fn(s.Queries.WithTx(tx)) })
}

func Audit(ctx context.Context, q *db.Queries, actor, action, entity string, id any, before, after any, reason string) error {
	enc := func(v any) []byte {
		if v == nil {
			return nil
		}
		b, _ := json.Marshal(v)
		return b
	}
	var r *string
	if reason != "" {
		r = &reason
	}
	return q.InsertAudit(ctx, db.InsertAuditParams{Actor: actor, Action: action, Entity: entity,
		EntityID: fmt.Sprint(id), Before: enc(before), After: enc(after), Reason: r})
}

func val[T any](p *T) (v T) {
	if p != nil {
		v = *p
	}
	return v
}

// Ptr returns nil for the zero value, which is how "unknown" is stored.
func Ptr[T comparable](v T) *T {
	var zero T
	if v == zero {
		return nil
	}
	return &v
}

func Event(e db.MatchEvent) domain.Event {
	return domain.Event{
		ID: e.ID.String(), MatchID: e.MatchID, Kind: domain.EventKind(e.Kind), TeamID: e.TeamID,
		PlayerID: val(e.PlayerID), AssistID: val(e.AssistPlayerID), GoalType: val(e.GoalType),
		CardColor: val(e.CardColor), CardReason: val(e.CardReason),
		Period: int(e.Period), ClockMs: e.ClockMs, CreatedAt: e.CreatedAt,
	}
}

// Load reads a whole tournament. It is a few hundred rows at most.
func Load(ctx context.Context, q *db.Queries, tournamentID int64) (domain.Data, error) {
	d := domain.Data{
		Events: map[int64][]domain.Event{}, Clocks: map[int64][]domain.ClockEvent{},
		Shootouts: map[int64]domain.Shootout{}, RankBonuses: map[int64]int{},
	}
	teams, err := q.ListTeams(ctx, tournamentID)
	if err != nil {
		return d, err
	}
	for _, t := range teams {
		d.Teams = append(d.Teams, domain.Team{ID: t.ID, Code: t.Code, Name: t.Name,
			JerseyColor: t.JerseyColor, ColorHex: t.ColorHex, SortOrder: int(t.SortOrder)})
	}
	players, err := q.ListPlayers(ctx, tournamentID)
	if err != nil {
		return d, err
	}
	for _, p := range players {
		d.Players = append(d.Players, domain.Player{ID: p.ID, TeamID: p.TeamID, Name: p.Name,
			IsCaptain: p.IsCaptain, AddedOnMatchDay: p.AddedOnMatchDay, SortOrder: int(p.SortOrder)})
	}
	matches, err := q.ListMatches(ctx, tournamentID)
	if err != nil {
		return d, err
	}
	for _, m := range matches {
		d.Matches = append(d.Matches, domain.Match{
			ID: m.ID, Number: int(m.Number), Stage: domain.Stage(m.Stage), Round: int(val(m.Round)),
			HomeSlot: m.HomeSlot, AwaySlot: m.AwaySlot, HomeTeamID: val(m.HomeTeamID), AwayTeamID: val(m.AwayTeamID),
			HomeEnd: m.HomeEnd, AwayEnd: m.AwayEnd, ScheduledStart: m.ScheduledStart, ScheduledEnd: m.ScheduledEnd,
			Periods: int(m.Periods), PeriodSeconds: int(m.PeriodSeconds), BreakSeconds: int(m.BreakSeconds),
			Status: domain.Status(m.Status)})
	}
	events, err := q.ListEvents(ctx, tournamentID)
	if err != nil {
		return d, err
	}
	for _, e := range events {
		d.Events[e.MatchID] = append(d.Events[e.MatchID], Event(e))
	}
	clocks, err := q.ListClockEvents(ctx, tournamentID)
	if err != nil {
		return d, err
	}
	for _, c := range clocks {
		d.Clocks[c.MatchID] = append(d.Clocks[c.MatchID],
			domain.ClockEvent{Period: int(c.Period), Kind: domain.ClockAction(c.Kind), At: c.At})
	}
	shootouts, err := q.ListShootouts(ctx, tournamentID)
	if err != nil {
		return d, err
	}
	for _, s := range shootouts {
		d.Shootouts[s.MatchID] = domain.Shootout{Home: int(s.HomeScore), Away: int(s.AwayScore)}
	}
	overrides, err := q.ListOverrides(ctx, tournamentID)
	if err != nil {
		return d, err
	}
	for _, o := range overrides {
		d.RankBonuses[o.TeamID] = int(o.RankBonus)
	}
	return d, nil
}
