package domain

// Score counts goals credited to each side.
func Score(m Match, events []Event) (home, away int) {
	for _, e := range events {
		if e.Kind != KindGoal {
			continue
		}
		switch e.TeamID {
		case m.HomeTeamID:
			home++
		case m.AwayTeamID:
			away++
		}
	}
	return home, away
}

// Outcome of a match from one side's perspective.
type Outcome string

const (
	Win  Outcome = "W"
	Draw Outcome = "D"
	Loss Outcome = "L"
)

// Result is a match's decided outcome. WinnerID/LoserID are 0 for a league draw
// or an undecided knockout draw (no shootout recorded yet).
type Result struct {
	Home, Away    int
	Shootout      *Shootout
	WinnerID      int64
	LoserID       int64
	DecidedByPens bool
}

func ResultOf(m Match, events []Event, so *Shootout) Result {
	h, a := Score(m, events)
	r := Result{Home: h, Away: a}
	switch {
	case h > a:
		r.WinnerID, r.LoserID = m.HomeTeamID, m.AwayTeamID
	case a > h:
		r.WinnerID, r.LoserID = m.AwayTeamID, m.HomeTeamID
	case m.Stage.IsKnockout() && so != nil:
		r.Shootout = so
		r.DecidedByPens = true
		if so.Home > so.Away {
			r.WinnerID, r.LoserID = m.HomeTeamID, m.AwayTeamID
		} else {
			r.WinnerID, r.LoserID = m.AwayTeamID, m.HomeTeamID
		}
	}
	return r
}

// NeedsShootout reports whether a finished knockout match is level and has no
// shootout yet, i.e. it cannot be confirmed.
func NeedsShootout(m Match, events []Event, so *Shootout) bool {
	if !m.Stage.IsKnockout() {
		return false
	}
	h, a := Score(m, events)
	return h == a && so == nil
}
