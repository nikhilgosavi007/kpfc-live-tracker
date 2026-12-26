package domain

import "sort"

type StandingRow struct {
	TeamID   int64     `json:"teamId"`
	Position int       `json:"position"`
	Played   int       `json:"played"`
	Won      int       `json:"won"`
	Drawn    int       `json:"drawn"`
	Lost     int       `json:"lost"`
	GF       int       `json:"gf"`
	GA       int       `json:"ga"`
	GD       int       `json:"gd"`
	Points   int       `json:"points"`
	Form     []Outcome `json:"form"` // oldest first
	Live     bool      `json:"live"` // includes a result that is not confirmed yet
	// TieUnresolved: level with another team after every computed tiebreaker,
	// so the organiser must record a shootout.
	TieUnresolved bool `json:"tieUnresolved"`
}

type StandingsOptions struct {
	UpToRound          int // 0 = all rounds
	IncludeProvisional bool
}

func (r *StandingRow) add(gf, ga int) {
	r.Played++
	r.GF += gf
	r.GA += ga
	r.GD = r.GF - r.GA
	switch {
	case gf > ga:
		r.Won++
		r.Points += 3
		r.Form = append(r.Form, Win)
	case gf == ga:
		r.Drawn++
		r.Points++
		r.Form = append(r.Form, Draw)
	default:
		r.Lost++
		r.Form = append(r.Form, Loss)
	}
}

// compare orders by points, goal difference, then goals scored.
// Positive means a ranks above b.
func compare(a, b *StandingRow) int {
	if a.Points != b.Points {
		return a.Points - b.Points
	}
	if a.GD != b.GD {
		return a.GD - b.GD
	}
	return a.GF - b.GF
}

// Standings ranks the league by points, GD, GF, head-to-head, then the
// organiser's shootout bonus (rule 11).
func Standings(d Data, opt StandingsOptions) []StandingRow {
	var counted []Match
	for _, m := range d.Matches {
		if m.Stage != StageLeague || (opt.UpToRound > 0 && m.Round > opt.UpToRound) {
			continue
		}
		if m.Status == StatusConfirmed ||
			(opt.IncludeProvisional && (m.Status == StatusLive || m.Status == StatusEnded)) {
			counted = append(counted, m)
		}
	}

	all := map[int64]bool{}
	order := map[int64]int{}
	for i, t := range d.Teams {
		all[t.ID] = true
		order[t.ID] = i
	}
	rows := tally(d, counted, all)
	list := make([]*StandingRow, 0, len(rows))
	for _, t := range d.Teams {
		list = append(list, rows[t.ID])
	}
	sort.SliceStable(list, func(i, j int) bool { return compare(list[i], list[j]) > 0 })

	for i := 0; i < len(list); {
		j := i + 1
		for j < len(list) && compare(list[i], list[j]) == 0 {
			j++
		}
		if j-i > 1 {
			breakTie(d, counted, list[i:j], order)
		}
		i = j
	}

	out := make([]StandingRow, len(list))
	for i, r := range list {
		r.Position = i + 1
		out[i] = *r
	}
	return out
}

func breakTie(d Data, counted []Match, group []*StandingRow, order map[int64]int) {
	ids := map[int64]bool{}
	for _, r := range group {
		ids[r.TeamID] = true
	}
	mini := tally(d, counted, ids)
	sort.SliceStable(group, func(i, j int) bool {
		a, b := group[i], group[j]
		if c := compare(mini[a.TeamID], mini[b.TeamID]); c != 0 {
			return c > 0
		}
		if x, y := d.RankBonuses[a.TeamID], d.RankBonuses[b.TeamID]; x != y {
			return x > y
		}
		return order[a.TeamID] < order[b.TeamID]
	})
	for i := 1; i < len(group); i++ {
		a, b := group[i-1], group[i]
		if a.Played > 0 && compare(mini[a.TeamID], mini[b.TeamID]) == 0 &&
			d.RankBonuses[a.TeamID] == d.RankBonuses[b.TeamID] {
			a.TieUnresolved, b.TieUnresolved = true, true
		}
	}
}

// tally builds rows from matches played between the given teams only.
func tally(d Data, matches []Match, ids map[int64]bool) map[int64]*StandingRow {
	rows := map[int64]*StandingRow{}
	for id := range ids {
		rows[id] = &StandingRow{TeamID: id, Form: []Outcome{}}
	}
	for _, m := range matches {
		h, a := rows[m.HomeTeamID], rows[m.AwayTeamID]
		if h == nil || a == nil {
			continue
		}
		hg, ag := Score(m, d.Events[m.ID])
		h.add(hg, ag)
		a.add(ag, hg)
		if m.Status != StatusConfirmed {
			h.Live, a.Live = true, true
		}
	}
	return rows
}

// LeagueComplete reports whether every league match is confirmed.
func LeagueComplete(d Data) bool {
	n := 0
	for _, m := range d.Matches {
		if m.Stage == StageLeague {
			n++
			if m.Status != StatusConfirmed {
				return false
			}
		}
	}
	return n > 0
}
