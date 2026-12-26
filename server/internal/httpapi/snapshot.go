package httpapi

import (
	"context"
	"encoding/csv"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"

	"kpfc/internal/domain"
	"kpfc/internal/store"
	"kpfc/internal/store/db"
)

type playerJSON struct {
	ID        int64  `json:"id"`
	Name      string `json:"name"`
	IsCaptain bool   `json:"isCaptain"`
	Added     bool   `json:"added"`
}

type teamJSON struct {
	ID      int64        `json:"id"`
	Code    string       `json:"code"`
	Name    string       `json:"name"`
	Captain string       `json:"captain"`
	Jersey  string       `json:"jersey"`
	Color   string       `json:"color"`
	Players []playerJSON `json:"players"`
}

type eventJSON struct {
	ID         string `json:"id"`
	Kind       string `json:"kind"`
	TeamID     int64  `json:"teamId"`
	PlayerID   int64  `json:"playerId,omitempty"`
	AssistID   int64  `json:"assistId,omitempty"`
	GoalType   string `json:"goalType,omitempty"`
	CardColor  string `json:"cardColor,omitempty"`
	CardReason string `json:"cardReason,omitempty"`
	Minute     string `json:"minute"`
}

type matchJSON struct {
	ID             int64             `json:"id"`
	Number         int               `json:"number"`
	Stage          domain.Stage      `json:"stage"`
	Round          int               `json:"round,omitempty"`
	Status         domain.Status     `json:"status"`
	Home           domain.Slot       `json:"home"`
	Away           domain.Slot       `json:"away"`
	HomeEnd        string            `json:"homeEnd"`
	AwayEnd        string            `json:"awayEnd"`
	ScheduledStart time.Time         `json:"scheduledStart"`
	ScheduledEnd   time.Time         `json:"scheduledEnd"`
	HomeScore      int               `json:"homeScore"`
	AwayScore      int               `json:"awayScore"`
	Shootout       *shootoutJSON     `json:"shootout,omitempty"`
	WinnerID       int64             `json:"winnerId,omitempty"`
	NeedsShootout  bool              `json:"needsShootout"`
	Clock          domain.ClockState `json:"clock"`
	Events         []eventJSON       `json:"events"`
	SentOff        []int64           `json:"sentOff"`
	Suspended      []int64           `json:"suspended"`
}

type shootoutJSON struct {
	Home int `json:"home"`
	Away int `json:"away"`
}

type snapshotJSON struct {
	ServerNow  time.Time `json:"serverNow"`
	Tournament struct {
		Slug     string `json:"slug"`
		Name     string `json:"name"`
		Date     string `json:"date"`
		Venue    string `json:"venue"`
		Timezone string `json:"timezone"`
	} `json:"tournament"`
	Teams          []teamJSON             `json:"teams"`
	Matches        []matchJSON            `json:"matches"`
	Standings      []domain.StandingRow   `json:"standings"`
	Rounds         [][]domain.StandingRow `json:"rounds"` // confirmed table after round 1..n
	LeagueComplete bool                   `json:"leagueComplete"`
	PlayerStats    []domain.PlayerStat    `json:"playerStats"`
	TeamStats      []domain.TeamStat      `json:"teamStats"`
}

func (s *Server) load(ctx context.Context, r *http.Request) (*snapshotJSON, error) {
	t, err := s.store.GetTournament(ctx, chi.URLParam(r, "slug"))
	if err != nil {
		return nil, err
	}
	if !t.IsPublic && s.session(r) == "" {
		return nil, fail(404, "Not found")
	}
	var d domain.Data
	if err := s.store.ReadTx(ctx, func(q *db.Queries) (err error) {
		d, err = store.Load(ctx, q, t.ID)
		return err
	}); err != nil {
		return nil, err
	}
	return build(t, d), nil
}

func build(t db.Tournament, d domain.Data) *snapshotJSON {
	d, slots := domain.ResolveSlots(d)
	out := &snapshotJSON{ServerNow: now(), LeagueComplete: domain.LeagueComplete(d)}
	out.Tournament.Slug, out.Tournament.Name, out.Tournament.Venue = t.Slug, t.Name, t.Venue
	out.Tournament.Date, out.Tournament.Timezone = t.Date.Format("2006-01-02"), t.Timezone

	for _, tm := range d.Teams {
		tj := teamJSON{ID: tm.ID, Code: tm.Code, Name: tm.Name, Jersey: tm.JerseyColor, Color: tm.ColorHex, Players: []playerJSON{}}
		for _, p := range d.Players {
			if p.TeamID != tm.ID {
				continue
			}
			tj.Players = append(tj.Players, playerJSON{p.ID, p.Name, p.IsCaptain, p.AddedOnMatchDay})
			if p.IsCaptain {
				tj.Captain, _, _ = strings.Cut(p.Name, " ")
			}
		}
		out.Teams = append(out.Teams, tj)
	}

	suspended := domain.Suspensions(d)
	rounds := 0
	for _, m := range d.Matches {
		rounds = max(rounds, m.Round)
		events := d.Events[m.ID]
		var so *domain.Shootout
		if v, found := d.Shootouts[m.ID]; found {
			so = &v
		}
		res := domain.ResultOf(m, events, so)
		mj := matchJSON{ID: m.ID, Number: m.Number, Stage: m.Stage, Round: m.Round, Status: m.Status,
			Home: slots[m.ID].Home, Away: slots[m.ID].Away, HomeEnd: m.HomeEnd, AwayEnd: m.AwayEnd,
			ScheduledStart: m.ScheduledStart, ScheduledEnd: m.ScheduledEnd, HomeScore: res.Home, AwayScore: res.Away,
			NeedsShootout: m.Status == domain.StatusEnded && domain.NeedsShootout(m, events, so),
			Clock:         domain.FoldClock(m, d.Clocks[m.ID]), Events: []eventJSON{}, SentOff: []int64{}, Suspended: []int64{}}
		if res.Shootout != nil {
			mj.Shootout = &shootoutJSON{res.Shootout.Home, res.Shootout.Away}
		}
		if m.Status == domain.StatusConfirmed {
			mj.WinnerID = res.WinnerID
		}
		for _, e := range events {
			mj.Events = append(mj.Events, eventJSON{e.ID, string(e.Kind), e.TeamID, e.PlayerID, e.AssistID,
				e.GoalType, e.CardColor, e.CardReason, domain.MinuteLabel(e.Period, e.ClockMs, m.PeriodSeconds)})
		}
		for _, e := range domain.SentOff(events) {
			mj.SentOff = append(mj.SentOff, e.PlayerID)
		}
		mj.Suspended = append(mj.Suspended, suspended[m.ID]...)
		out.Matches = append(out.Matches, mj)
	}

	out.Standings = domain.Standings(d, domain.StandingsOptions{IncludeProvisional: true})
	for r := 1; r <= rounds; r++ {
		out.Rounds = append(out.Rounds, domain.Standings(d, domain.StandingsOptions{UpToRound: r}))
	}
	out.PlayerStats, out.TeamStats = domain.Stats(d)
	return out
}

func (s *Server) snapshot(w http.ResponseWriter, r *http.Request) error {
	snap, err := s.load(r.Context(), r)
	if err != nil {
		return err
	}
	writeJSON(w, 200, snap)
	return nil
}

func (s *Server) exportJSON(w http.ResponseWriter, r *http.Request) error {
	snap, err := s.load(r.Context(), r)
	if err != nil {
		return err
	}
	w.Header().Set("Content-Disposition", `attachment; filename="`+snap.Tournament.Slug+`.json"`)
	writeJSON(w, 200, snap)
	return nil
}

// exportCSV writes one row per goal or card, and one row for a match without any.
func (s *Server) exportCSV(w http.ResponseWriter, r *http.Request) error {
	snap, err := s.load(r.Context(), r)
	if err != nil {
		return err
	}
	teams, players := map[int64]string{}, map[int64]string{}
	for _, t := range snap.Teams {
		teams[t.ID] = t.Name
		for _, p := range t.Players {
			players[p.ID] = csvSafe(p.Name)
		}
		teams[t.ID] = csvSafe(t.Name)
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="`+snap.Tournament.Slug+`.csv"`)
	c := csv.NewWriter(w)
	_ = c.Write([]string{"match", "stage", "status", "home", "away", "score", "shootout", "extra_time_s", "minute", "event", "team", "player", "assist", "detail"})
	for _, m := range snap.Matches {
		pens, extra := "", int64(0)
		if m.Shootout != nil {
			pens = fmt.Sprintf("%d:%d", m.Shootout.Home, m.Shootout.Away)
		}
		for _, x := range m.Clock.ExtraMs {
			extra += x / 1000
		}
		base := []string{fmt.Sprint(m.Number), string(m.Stage), string(m.Status), teams[m.Home.TeamID], teams[m.Away.TeamID],
			fmt.Sprintf("%d:%d", m.HomeScore, m.AwayScore), pens, fmt.Sprint(extra)}
		if len(m.Events) == 0 {
			_ = c.Write(append(base, "", "", "", "", "", ""))
		}
		for _, e := range m.Events {
			player := players[e.PlayerID]
			if player == "" {
				player = "Unknown"
			}
			detail := strings.TrimSpace(e.GoalType + e.CardColor + " " + e.CardReason)
			_ = c.Write(append(base[:len(base):len(base)], e.Minute, e.Kind, teams[e.TeamID], player, players[e.AssistID], detail))
		}
	}
	c.Flush()
	return c.Error()
}

// csvSafe stops spreadsheet apps from running a name as a formula.
func csvSafe(s string) string {
	if s != "" && strings.ContainsRune("=+-@", rune(s[0])) {
		return "'" + s
	}
	return s
}
