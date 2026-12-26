package domain

import (
	"strconv"
	"strings"
)

// Slot is one side of a match. TeamID is set once the team is certain; HintID
// is the team that would fill the slot if the league ended now.
type Slot struct {
	Ref    string `json:"ref"`
	Label  string `json:"label"`
	TeamID int64  `json:"teamId,omitempty"`
	HintID int64  `json:"hintId,omitempty"`
}

type ResolvedMatch struct {
	Home Slot
	Away Slot
}

// ResolveSlots returns d with every decided team filled in, plus the slots by
// match ID. Teams already stored on a match (locked at kick-off) always win, so
// a later league correction never reshuffles a knockout match that has begun.
func ResolveSlots(d Data) (Data, map[int64]ResolvedMatch) {
	complete := LeagueComplete(d)
	final := Standings(d, StandingsOptions{})
	live := Standings(d, StandingsOptions{IncludeProvisional: true})

	matches := append([]Match(nil), d.Matches...)
	d.Matches = matches
	byNumber := map[int]int{}
	for i, m := range matches {
		byNumber[m.Number] = i
	}

	resolve := func(ref string, stored int64) Slot {
		s := Slot{Ref: ref, Label: ref, TeamID: stored}
		kind, arg, _ := strings.Cut(ref, ":")
		n, _ := strconv.Atoi(arg)
		switch kind {
		case "team":
			s.Label = arg
		case "league":
			s.Label = ordinal(n)
			if n < 1 || n > len(final) || s.TeamID != 0 {
				break
			}
			// An unresolved tie across this position needs a shootout first.
			if complete && !final[n-1].TieUnresolved {
				s.TeamID = final[n-1].TeamID
			} else if live[n-1].Played > 0 {
				s.HintID = live[n-1].TeamID
			}
		case "winner", "loser":
			i, ok := byNumber[n]
			if !ok {
				break
			}
			src := matches[i]
			s.Label = strings.ToUpper(string(src.Stage)) + " " + kind
			if s.TeamID != 0 || src.Status != StatusConfirmed {
				break
			}
			var so *Shootout
			if v, ok := d.Shootouts[src.ID]; ok {
				so = &v
			}
			r := ResultOf(src, d.Events[src.ID], so)
			if kind == "winner" {
				s.TeamID = r.WinnerID
			} else {
				s.TeamID = r.LoserID
			}
		}
		return s
	}

	// Matches are in number order, so SF1 is resolved before SF2 and the final.
	slots := map[int64]ResolvedMatch{}
	for i := range matches {
		m := &matches[i]
		rm := ResolvedMatch{Home: resolve(m.HomeSlot, m.HomeTeamID), Away: resolve(m.AwaySlot, m.AwayTeamID)}
		m.HomeTeamID, m.AwayTeamID = rm.Home.TeamID, rm.Away.TeamID
		slots[m.ID] = rm
	}
	return d, slots
}

func ordinal(n int) string {
	switch n {
	case 1:
		return "1st"
	case 2:
		return "2nd"
	case 3:
		return "3rd"
	}
	return strconv.Itoa(n) + "th"
}
