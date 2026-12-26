// Package seed loads the fixture list and squads transcribed from docs/*.pdf.
// Captains' phone numbers are deliberately left out.
package seed

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"

	"kpfc/internal/store"
	"kpfc/internal/store/db"
)

var teams = []struct {
	code, name, jersey, hex string
	players                 []string // captain first
}{
	{"A", "Winner FC", "Black", "#17181c", []string{"Amay Kekan", "Shubham More", "Yash Messi", "Vaishnav", "Aniket Saste", "Anirudh", "Shubham Shinde"}},
	{"B", "Team Blue", "Blue", "#2f6bff", []string{"Kunal Nikam", "Atharva More", "Kavya", "Archit N", "Shreyas N", "Aryan Pednekar", "Bhavesh"}},
	{"C", "Maverick FC", "Red", "#e5323b", []string{"Harshal Sawant", "Shrot Vaje", "Ashmit Surve", "Aditya Gupta", "Ved Khamkar", "Aditya Ghadge", "Sammy"}},
	{"D", "Team White", "White", "#f4f5f7", []string{"Atharva Kanhere", "Pratham Mohite", "Aarush", "Vardan", "Rudra", "Yash Mokal", "Rohit Repale"}},
}

// First team plays from the Gym end, second from the Tower end.
var league = []string{"AB", "CD", "AC", "BD", "BC", "AD", "CB", "DA", "BA", "DC", "DB", "CA"}

var knockout = []struct {
	number                 int32
	stage, home, away      string
	start, end             string
	periodSeconds, breakSs int32
}{
	{13, "sf1", "league:1", "league:2", "10:45", "11:00", 7 * 60, 60},
	{14, "sf2", "loser:13", "league:3", "11:15", "11:30", 7 * 60, 60},
	{15, "final", "winner:13", "winner:14", "11:45", "12:07", 10 * 60, 120},
}

const date = "2026-12-27"

// RealSlug is the public tournament.
const RealSlug = "kpfc-2026"

// Run creates the real tournament and the hidden rehearsal copy if missing.
func Run(ctx context.Context, s *store.Store) error {
	if err := ensure(ctx, s, RealSlug, "KPFC Football Tournament", true); err != nil {
		return err
	}
	return ensure(ctx, s, "rehearsal", "Rehearsal", false)
}

// ResetRehearsal wipes the practice copy and creates it again. The queries only
// match the hidden tournament, so the real one cannot be touched.
func ResetRehearsal(ctx context.Context, s *store.Store) error {
	if err := s.Tx(ctx, func(q *db.Queries) error {
		// Matches go first because their events reference teams and players.
		if err := q.DeleteRehearsalMatches(ctx); err != nil {
			return err
		}
		return q.DeleteRehearsal(ctx)
	}); err != nil {
		return err
	}
	return Run(ctx, s)
}

func ensure(ctx context.Context, s *store.Store, slug, name string, public bool) error {
	_, err := s.GetTournament(ctx, slug)
	if err == nil {
		return nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return err
	}
	return s.Tx(ctx, func(q *db.Queries) error { return insert(ctx, q, slug, name, public) })
}

func insert(ctx context.Context, q *db.Queries, slug, name string, public bool) error {
	ist := time.FixedZone("IST", 5*3600+1800)
	at := func(hhmm string) (time.Time, error) {
		return time.ParseInLocation("2006-01-02 15:04", date+" "+hhmm, ist)
	}
	day, err := time.Parse("2006-01-02", date)
	if err != nil {
		return err
	}
	t, err := q.InsertTournament(ctx, db.InsertTournamentParams{Slug: slug, Name: name, Date: day,
		Venue: "Kashish Park Football Turf", Timezone: "Asia/Kolkata", IsPublic: public})
	if err != nil {
		return err
	}
	ids := map[string]int64{}
	for i, tm := range teams {
		id, err := q.InsertTeam(ctx, db.InsertTeamParams{TournamentID: t.ID, Code: tm.code, Name: tm.name,
			JerseyColor: tm.jersey, ColorHex: tm.hex, SortOrder: int32(i)})
		if err != nil {
			return err
		}
		ids[tm.code] = id
		for j, p := range tm.players {
			if _, err := q.InsertPlayer(ctx, db.InsertPlayerParams{TeamID: id, Name: p, IsCaptain: j == 0, SortOrder: int32(j)}); err != nil {
				return err
			}
		}
	}
	first, err := at("07:30")
	if err != nil {
		return err
	}
	for i, pair := range league {
		h, a := pair[:1], pair[1:]
		hid, aid := ids[h], ids[a]
		round := int32(i/2 + 1)
		start := first.Add(time.Duration(i) * 15 * time.Minute)
		if err := q.InsertMatch(ctx, db.InsertMatchParams{TournamentID: t.ID, Number: int32(i + 1), Stage: "league",
			Round: &round, HomeSlot: "team:" + h, AwaySlot: "team:" + a, HomeTeamID: &hid, AwayTeamID: &aid,
			ScheduledStart: start, ScheduledEnd: start.Add(10 * time.Minute), Periods: 1, PeriodSeconds: 600}); err != nil {
			return fmt.Errorf("match %d: %w", i+1, err)
		}
	}
	for _, k := range knockout {
		start, err := at(k.start)
		if err != nil {
			return err
		}
		end, err := at(k.end)
		if err != nil {
			return err
		}
		if err := q.InsertMatch(ctx, db.InsertMatchParams{TournamentID: t.ID, Number: k.number, Stage: k.stage,
			HomeSlot: k.home, AwaySlot: k.away, ScheduledStart: start, ScheduledEnd: end,
			Periods: 2, PeriodSeconds: k.periodSeconds, BreakSeconds: k.breakSs}); err != nil {
			return fmt.Errorf("match %d: %w", k.number, err)
		}
	}
	return nil
}
