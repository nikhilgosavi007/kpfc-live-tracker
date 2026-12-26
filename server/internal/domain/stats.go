package domain

import "sort"

// Suspensions maps match ID to the players banned from it. A red card, or two
// yellows in one match, bans the player from the team's next match (rules 6-7).
// Call with resolved data so knockout opponents are known.
func Suspensions(d Data) map[int64][]int64 {
	out := map[int64][]int64{}
	for i, m := range d.Matches {
		for _, e := range SentOff(d.Events[m.ID]) {
			for _, next := range d.Matches[i+1:] {
				if next.HomeTeamID == e.TeamID || next.AwayTeamID == e.TeamID {
					out[next.ID] = append(out[next.ID], e.PlayerID)
					break
				}
			}
		}
	}
	return out
}

// SentOff returns, once per player, the card that got them dismissed.
func SentOff(events []Event) []Event {
	yellows, off := map[int64]int{}, map[int64]bool{}
	var out []Event
	for _, e := range events {
		if e.Kind != KindCard || e.PlayerID == 0 || off[e.PlayerID] {
			continue
		}
		if e.CardColor == CardYellow {
			yellows[e.PlayerID]++
		}
		if e.CardColor == CardRed || yellows[e.PlayerID] >= 2 {
			off[e.PlayerID] = true
			out = append(out, e)
		}
	}
	return out
}

type PlayerStat struct {
	PlayerID int64 `json:"playerId"`
	TeamID   int64 `json:"teamId"`
	Goals    int   `json:"goals"`
	Assists  int   `json:"assists"`
	OwnGoals int   `json:"ownGoals"`
	Yellow   int   `json:"yellow"`
	Red      int   `json:"red"`
}

type TeamStat struct {
	TeamID      int64 `json:"teamId"`
	Played      int   `json:"played"`
	GF          int   `json:"gf"`
	GA          int   `json:"ga"`
	CleanSheets int   `json:"cleanSheets"`
	Yellow      int   `json:"yellow"`
	Red         int   `json:"red"`
	FairPlay    int   `json:"fairPlay"` // yellow 1, red 3; lower is better
}

// Stats covers all matches, knockout included. Clean sheets need a confirmed
// result. Shootout kicks are not goals.
func Stats(d Data) ([]PlayerStat, []TeamStat) {
	ps := map[int64]*PlayerStat{}
	for _, p := range d.Players {
		ps[p.ID] = &PlayerStat{PlayerID: p.ID, TeamID: p.TeamID}
	}
	ts := map[int64]*TeamStat{}
	for _, t := range d.Teams {
		ts[t.ID] = &TeamStat{TeamID: t.ID}
	}
	for _, m := range d.Matches {
		for _, e := range d.Events[m.ID] {
			p, t := ps[e.PlayerID], ts[e.TeamID]
			if e.Kind == KindCard {
				if t != nil {
					if e.CardColor == CardRed {
						t.Red++
						t.FairPlay += 3
					} else {
						t.Yellow++
						t.FairPlay++
					}
				}
				if p != nil {
					if e.CardColor == CardRed {
						p.Red++
					} else {
						p.Yellow++
					}
				}
				continue
			}
			if p != nil {
				if e.IsOwnGoal() {
					p.OwnGoals++
				} else {
					p.Goals++
				}
			}
			if a := ps[e.AssistID]; a != nil {
				a.Assists++
			}
		}
		h, a := ts[m.HomeTeamID], ts[m.AwayTeamID]
		if m.Status != StatusConfirmed || h == nil || a == nil {
			continue
		}
		hg, ag := Score(m, d.Events[m.ID])
		h.Played++
		a.Played++
		h.GF, h.GA = h.GF+hg, h.GA+ag
		a.GF, a.GA = a.GF+ag, a.GA+hg
		if ag == 0 {
			h.CleanSheets++
		}
		if hg == 0 {
			a.CleanSheets++
		}
	}
	players := make([]PlayerStat, 0, len(d.Players))
	for _, p := range d.Players {
		players = append(players, *ps[p.ID])
	}
	sort.SliceStable(players, func(i, j int) bool {
		if players[i].Goals != players[j].Goals {
			return players[i].Goals > players[j].Goals
		}
		return players[i].Assists > players[j].Assists
	})
	teams := make([]TeamStat, 0, len(d.Teams))
	for _, t := range d.Teams {
		teams = append(teams, *ts[t.ID])
	}
	return players, teams
}
