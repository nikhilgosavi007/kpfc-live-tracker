package httpapi

import (
	"context"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"kpfc/internal/domain"
	"kpfc/internal/seed"
	"kpfc/internal/store"
	"kpfc/internal/store/db"
)

// matchTx is the state a match action works on.
type matchTx struct {
	q     *db.Queries
	row   db.Match
	match domain.Match // teams resolved
	data  domain.Data  // resolved
	actor string
}

func (m *matchTx) clock() domain.ClockState {
	return domain.FoldClock(m.match, m.data.Clocks[m.match.ID])
}

func (m *matchTx) audit(ctx context.Context, action, reason string, after any) error {
	return store.Audit(ctx, m.q, m.actor, action, "match", m.row.ID, nil, after, reason)
}

// withMatch serialises all changes to a tournament, so checks such as "only one
// live match" cannot race.
func (s *Server) withMatch(r *http.Request, matchID int64, fn func(m *matchTx) error) error {
	ctx := r.Context()
	return s.store.Tx(ctx, func(q *db.Queries) error {
		row, err := q.LockMatch(ctx, matchID)
		if err != nil {
			return err
		}
		if _, err := q.LockTournament(ctx, row.TournamentID); err != nil {
			return err
		}
		d, err := store.Load(ctx, q, row.TournamentID)
		if err != nil {
			return err
		}
		d, _ = domain.ResolveSlots(d)
		m := &matchTx{q: q, row: row, data: d, actor: actor(r)}
		for _, x := range d.Matches {
			if x.ID == matchID {
				m.match = x
			}
		}
		return fn(m)
	})
}

func (s *Server) clock(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	var in struct {
		Action domain.ClockAction `json:"action"`
		AgoMs  int64              `json:"agoMs"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	ctx := r.Context()
	if err := s.withMatch(r, id, func(m *matchTx) error {
		at := tappedAt(in.AgoMs)
		// Never earlier than the previous clock action.
		if prev := m.data.Clocks[id]; len(prev) > 0 && at.Before(prev[len(prev)-1].At) {
			at = prev[len(prev)-1].At
		}
		before := m.clock()
		after, err := before.Apply(in.Action, at, m.match.BreakSeconds)
		if err != nil {
			return err
		}
		if before.Phase == domain.PhasePre {
			if m.match.HomeTeamID == 0 || m.match.AwayTeamID == 0 {
				return fail(409, "The teams for this match are not decided yet")
			}
			for _, x := range m.data.Matches {
				if x.Status == domain.StatusLive {
					return fail(409, "Another match is still in progress")
				}
			}
			// Lock the teams in, so later corrections cannot reshuffle this match.
			if err := m.q.SetMatchTeams(ctx, db.SetMatchTeamsParams{ID: id,
				HomeTeamID: &m.match.HomeTeamID, AwayTeamID: &m.match.AwayTeamID}); err != nil {
				return err
			}
			if err := m.q.SetMatchStatus(ctx, db.SetMatchStatusParams{ID: id, Status: string(domain.StatusLive)}); err != nil {
				return err
			}
		}
		if after.Phase == domain.PhaseFinished {
			// Ending the match makes the result final, unless a shootout must decide it first.
			done := db.SetMatchStatusParams{ID: id, Status: string(domain.StatusConfirmed), ConfirmedAt: &at}
			if domain.NeedsShootout(m.match, m.data.Events[id], nil) {
				done = db.SetMatchStatusParams{ID: id, Status: string(domain.StatusEnded)}
			}
			if err := m.q.SetMatchStatus(ctx, done); err != nil {
				return err
			}
		}
		if err := m.q.InsertClockEvent(ctx, db.InsertClockEventParams{MatchID: id, Period: int32(after.Period),
			Kind: string(in.Action), At: at, Actor: m.actor}); err != nil {
			return err
		}
		return store.Audit(ctx, m.q, m.actor, "clock."+string(in.Action), "match", id,
			map[string]any{"elapsedMs": before.ElapsedMs(at), "period": before.Period}, after, "")
	}); err != nil {
		return err
	}
	return ok(w)
}

// tappedAt is when the organiser pressed the button. Confirming a dialog or
// picking a player takes a few seconds that must not count as play.
func tappedAt(agoMs int64) time.Time {
	return now().Add(-time.Duration(min(max(agoMs, 0), 60_000)) * time.Millisecond)
}

type eventInput struct {
	ID         uuid.UUID `json:"id"`
	Kind       string    `json:"kind"`
	TeamID     int64     `json:"teamId"`
	PlayerID   int64     `json:"playerId"`
	AssistID   int64     `json:"assistId"`
	GoalType   string    `json:"goalType"`
	CardColor  string    `json:"cardColor"`
	CardReason string    `json:"cardReason"`
	AgoMs      int64     `json:"agoMs"`
}

func oneOf(v string, allowed ...string) bool {
	for _, a := range allowed {
		if v == a {
			return true
		}
	}
	return false
}

func (in eventInput) validate(m *matchTx) error {
	if in.TeamID == 0 || (in.TeamID != m.match.HomeTeamID && in.TeamID != m.match.AwayTeamID) {
		return fail(400, "That team is not playing in this match")
	}
	team := map[int64]int64{}
	for _, p := range m.data.Players {
		team[p.ID] = p.TeamID
	}
	playerTeam := in.TeamID
	switch in.Kind {
	case "goal":
		if in.CardColor != "" || in.CardReason != "" || !oneOf(in.GoalType, "", domain.GoalOpenPlay, domain.GoalCorner, domain.GoalPenalty, domain.GoalOwnGoal) {
			return fail(400, "Invalid goal details")
		}
		if in.GoalType == domain.GoalOwnGoal {
			playerTeam = m.match.HomeTeamID + m.match.AwayTeamID - in.TeamID
			if in.AssistID != 0 {
				return fail(400, "An own goal has no assist")
			}
		}
		if in.AssistID != 0 && (team[in.AssistID] != in.TeamID || in.AssistID == in.PlayerID) {
			return fail(400, "The assist must come from a team-mate")
		}
	case "card":
		if in.GoalType != "" || in.AssistID != 0 || !oneOf(in.CardColor, domain.CardYellow, domain.CardRed) ||
			!oneOf(in.CardReason, "", "rough", "dissent", "unsporting", "violence", "abuse") {
			return fail(400, "Invalid card details")
		}
	default:
		return fail(400, "Invalid event")
	}
	if in.PlayerID != 0 && team[in.PlayerID] != playerTeam {
		return fail(400, "That player is not in the right team")
	}
	return nil
}

func (m *matchTx) editable() error {
	switch m.match.Status {
	case domain.StatusLive, domain.StatusEnded:
		return nil
	case domain.StatusConfirmed:
		return fail(409, "This result is confirmed. Reopen the match first.")
	}
	return fail(409, "The match has not started")
}

func (s *Server) addEvent(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	var in eventInput
	if err := readJSON(r, &in); err != nil {
		return err
	}
	if in.ID == uuid.Nil {
		return fail(400, "Missing event id")
	}
	ctx := r.Context()
	if err := s.withMatch(r, id, func(m *matchTx) error {
		if err := m.editable(); err != nil {
			return err
		}
		if err := in.validate(m); err != nil {
			return err
		}
		c := m.clock()
		n, err := m.q.InsertEvent(ctx, db.InsertEventParams{ID: in.ID, MatchID: id, Kind: in.Kind, TeamID: in.TeamID,
			PlayerID: store.Ptr(in.PlayerID), AssistPlayerID: store.Ptr(in.AssistID), GoalType: store.Ptr(in.GoalType),
			CardColor: store.Ptr(in.CardColor), CardReason: store.Ptr(in.CardReason),
			Period: int32(c.Period), ClockMs: c.ElapsedMs(tappedAt(in.AgoMs))})
		if err != nil || n == 0 { // n == 0: a retry of a tap already saved
			return err
		}
		return store.Audit(ctx, m.q, m.actor, "event.add", "event", in.ID, nil, in, "")
	}); err != nil {
		return err
	}
	return ok(w)
}

func (s *Server) withEvent(r *http.Request, fn func(m *matchTx, e db.MatchEvent) error) error {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		return fail(404, "Not found")
	}
	e, err := s.store.GetEvent(r.Context(), id)
	if err != nil {
		return err
	}
	return s.withMatch(r, e.MatchID, func(m *matchTx) error {
		// Re-read now that the match is locked.
		if e, err = m.q.GetEvent(r.Context(), id); err != nil {
			return err
		}
		if err := m.editable(); err != nil {
			return err
		}
		return fn(m, e)
	})
}

func (s *Server) editEvent(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		PlayerID   *int64  `json:"playerId"`
		AssistID   *int64  `json:"assistId"`
		GoalType   *string `json:"goalType"`
		CardColor  *string `json:"cardColor"`
		CardReason *string `json:"cardReason"`
		Minute     *int    `json:"minute"` // match minute, 1-based
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	ctx := r.Context()
	if err := s.withEvent(r, func(m *matchTx, row db.MatchEvent) error {
		if row.VoidedAt != nil {
			return fail(409, "That entry was deleted")
		}
		old := store.Event(row)
		n := eventInput{ID: row.ID, Kind: row.Kind, TeamID: old.TeamID, PlayerID: old.PlayerID, AssistID: old.AssistID,
			GoalType: old.GoalType, CardColor: old.CardColor, CardReason: old.CardReason}
		set(&n.PlayerID, in.PlayerID)
		set(&n.AssistID, in.AssistID)
		set(&n.GoalType, in.GoalType)
		set(&n.CardColor, in.CardColor)
		set(&n.CardReason, in.CardReason)
		if err := n.validate(m); err != nil {
			return err
		}
		period, ms := row.Period, row.ClockMs
		if in.Minute != nil {
			perPeriod := m.match.PeriodSeconds / 60
			if *in.Minute < 1 || *in.Minute > perPeriod*m.match.Periods {
				return fail(400, "That minute is outside the match")
			}
			period = int32((*in.Minute-1)/perPeriod + 1)
			ms = int64((*in.Minute-1)%perPeriod) * 60_000
		}
		if err := m.q.UpdateEvent(ctx, db.UpdateEventParams{ID: row.ID, PlayerID: store.Ptr(n.PlayerID),
			AssistPlayerID: store.Ptr(n.AssistID), GoalType: store.Ptr(n.GoalType), CardColor: store.Ptr(n.CardColor),
			CardReason: store.Ptr(n.CardReason), Period: period, ClockMs: ms}); err != nil {
			return err
		}
		return store.Audit(ctx, m.q, m.actor, "event.edit", "event", row.ID, row, n, "")
	}); err != nil {
		return err
	}
	return ok(w)
}

func set[T any](dst *T, src *T) {
	if src != nil {
		*dst = *src
	}
}

func (s *Server) deleteEvent(w http.ResponseWriter, r *http.Request) error {
	ctx := r.Context()
	if err := s.withEvent(r, func(m *matchTx, row db.MatchEvent) error {
		if row.VoidedAt != nil {
			return nil
		}
		if err := m.q.VoidEvent(ctx, db.VoidEventParams{ID: row.ID}); err != nil {
			return err
		}
		return store.Audit(ctx, m.q, m.actor, "event.delete", "event", row.ID, row, nil, "")
	}); err != nil {
		return err
	}
	return ok(w)
}

func (s *Server) shootout(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	var in struct {
		Home int `json:"home"`
		Away int `json:"away"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	ctx := r.Context()
	if err := s.withMatch(r, id, func(m *matchTx) error {
		if m.match.Status != domain.StatusEnded || !domain.NeedsShootout(m.match, m.data.Events[id], nil) {
			return fail(409, "A shootout is only for a level knockout match after full time")
		}
		if in.Home < 0 || in.Away < 0 || in.Home > 99 || in.Away > 99 || in.Home == in.Away {
			return fail(400, "A shootout needs a winner")
		}
		if err := m.q.UpsertShootout(ctx, db.UpsertShootoutParams{MatchID: id, HomeScore: int32(in.Home), AwayScore: int32(in.Away)}); err != nil {
			return err
		}
		at := now()
		if err := m.q.SetMatchStatus(ctx, db.SetMatchStatusParams{ID: id, Status: string(domain.StatusConfirmed), ConfirmedAt: &at}); err != nil {
			return err
		}
		return m.audit(ctx, "shootout", "", in)
	}); err != nil {
		return err
	}
	return ok(w)
}

func (s *Server) confirm(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	ctx := r.Context()
	if err := s.withMatch(r, id, func(m *matchTx) error {
		if m.match.Status == domain.StatusConfirmed {
			return nil
		}
		if m.match.Status != domain.StatusEnded {
			return fail(409, "End the match first")
		}
		var so *domain.Shootout
		if v, found := m.data.Shootouts[id]; found {
			so = &v
		}
		if domain.NeedsShootout(m.match, m.data.Events[id], so) {
			return fail(409, "Enter the shootout score first")
		}
		at := now()
		if err := m.q.SetMatchStatus(ctx, db.SetMatchStatusParams{ID: id, Status: string(domain.StatusConfirmed), ConfirmedAt: &at}); err != nil {
			return err
		}
		return m.audit(ctx, "confirm", "", domain.ResultOf(m.match, m.data.Events[id], so))
	}); err != nil {
		return err
	}
	return ok(w)
}

func (s *Server) reopen(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	var in struct {
		Reason string `json:"reason"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	in.Reason = strings.TrimSpace(in.Reason)
	if in.Reason == "" || len(in.Reason) > 300 {
		return fail(400, "Give a short reason for reopening")
	}
	ctx := r.Context()
	if err := s.withMatch(r, id, func(m *matchTx) error {
		if m.match.Status != domain.StatusConfirmed {
			return fail(409, "This match is not confirmed")
		}
		if err := m.q.SetMatchStatus(ctx, db.SetMatchStatusParams{ID: id, Status: string(domain.StatusEnded)}); err != nil {
			return err
		}
		return m.audit(ctx, "reopen", in.Reason, nil)
	}); err != nil {
		return err
	}
	return ok(w)
}

func (s *Server) reschedule(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	var in struct {
		ScheduledStart time.Time `json:"scheduledStart"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	ctx := r.Context()
	if err := s.withMatch(r, id, func(m *matchTx) error {
		if m.match.Status != domain.StatusScheduled {
			return fail(409, "The match has already started")
		}
		if d := in.ScheduledStart.Sub(m.row.ScheduledStart).Abs(); d > 48*time.Hour {
			return fail(400, "That time is too far from the schedule")
		}
		end := in.ScheduledStart.Add(m.row.ScheduledEnd.Sub(m.row.ScheduledStart))
		if err := m.q.SetMatchSchedule(ctx, db.SetMatchScheduleParams{ID: id, ScheduledStart: in.ScheduledStart, ScheduledEnd: end}); err != nil {
			return err
		}
		return m.audit(ctx, "reschedule", "", map[string]time.Time{"from": m.row.ScheduledStart, "to": in.ScheduledStart})
	}); err != nil {
		return err
	}
	return ok(w)
}

func cleanName(s string) (string, error) {
	s = strings.Join(strings.Fields(s), " ")
	if s == "" || len([]rune(s)) > 40 {
		return "", fail(400, "Enter a name of up to 40 characters")
	}
	return s, nil
}

func (s *Server) addPlayer(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	var in struct {
		Name string `json:"name"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	name, err := cleanName(in.Name)
	if err != nil {
		return err
	}
	ctx := r.Context()
	var p db.Player
	if err := s.store.Tx(ctx, func(q *db.Queries) error {
		if _, err := q.GetTeam(ctx, id); err != nil {
			return err
		}
		if p, err = q.InsertPlayer(ctx, db.InsertPlayerParams{TeamID: id, Name: name, AddedOnMatchDay: true, SortOrder: 100}); err != nil {
			return err
		}
		return store.Audit(ctx, q, actor(r), "player.add", "player", p.ID, nil, p, "")
	}); err != nil {
		return err
	}
	writeJSON(w, 201, map[string]int64{"id": p.ID})
	return nil
}

func (s *Server) editPlayer(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	var in struct {
		Name string `json:"name"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	name, err := cleanName(in.Name)
	if err != nil {
		return err
	}
	ctx := r.Context()
	if err := s.store.Tx(ctx, func(q *db.Queries) error {
		p, err := q.GetPlayer(ctx, id)
		if err != nil {
			return err
		}
		if err := q.UpdatePlayerName(ctx, db.UpdatePlayerNameParams{ID: id, Name: name}); err != nil {
			return err
		}
		return store.Audit(ctx, q, actor(r), "player.rename", "player", id, p.Name, name, "")
	}); err != nil {
		return err
	}
	return ok(w)
}

func (s *Server) editTeam(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	var in struct {
		Name      *string `json:"name"`
		CaptainID *int64  `json:"captainId"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	ctx := r.Context()
	if err := s.store.Tx(ctx, func(q *db.Queries) error {
		t, err := q.GetTeam(ctx, id)
		if err != nil {
			return err
		}
		if in.Name != nil {
			name, err := cleanName(*in.Name)
			if err != nil {
				return err
			}
			if err := q.UpdateTeamName(ctx, db.UpdateTeamNameParams{ID: id, Name: name}); err != nil {
				return err
			}
		}
		if in.CaptainID != nil {
			p, err := q.GetPlayer(ctx, *in.CaptainID)
			if err != nil || p.TeamID != id {
				return fail(400, "The captain must be in the team")
			}
			if err := q.SetCaptain(ctx, db.SetCaptainParams{TeamID: id, PlayerID: p.ID}); err != nil {
				return err
			}
		}
		return store.Audit(ctx, q, actor(r), "team.edit", "team", id, t, in, "")
	}); err != nil {
		return err
	}
	return ok(w)
}

// tiebreak stores the shootout order for league ties nothing else separates.
// The first team in order ranks highest.
func (s *Server) tiebreak(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Order []int64 `json:"order"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	ctx := r.Context()
	t, err := s.store.GetTournament(ctx, chi.URLParam(r, "slug"))
	if err != nil {
		return err
	}
	if err := s.store.Tx(ctx, func(q *db.Queries) error {
		if _, err := q.LockTournament(ctx, t.ID); err != nil {
			return err
		}
		teams, err := q.ListTeams(ctx, t.ID)
		if err != nil {
			return err
		}
		bonus := map[int64]int32{}
		for i, id := range in.Order {
			bonus[id] = int32(len(in.Order) - i)
		}
		known := 0
		for _, tm := range teams {
			if bonus[tm.ID] > 0 {
				known++
			}
		}
		if known != len(in.Order) {
			return fail(400, "Unknown or repeated team")
		}
		for _, tm := range teams {
			if err := q.UpsertOverride(ctx, db.UpsertOverrideParams{TournamentID: t.ID, TeamID: tm.ID, RankBonus: bonus[tm.ID]}); err != nil {
				return err
			}
		}
		return store.Audit(ctx, q, actor(r), "tiebreak", "tournament", t.ID, nil, in, "")
	}); err != nil {
		return err
	}
	return ok(w)
}

// resetRehearsal clears the practice copy. It takes no input, so there is no way
// to point it at the real tournament.
func (s *Server) resetRehearsal(w http.ResponseWriter, r *http.Request) error {
	ctx := r.Context()
	if err := seed.ResetRehearsal(ctx, s.store); err != nil {
		return err
	}
	if err := store.Audit(ctx, s.store.Queries, actor(r), "rehearsal.reset", "tournament", "rehearsal", nil, nil, ""); err != nil {
		return err
	}
	return ok(w)
}
