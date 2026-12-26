package domain

import (
	"errors"
	"fmt"
	"reflect"
	"testing"
	"time"
)

var t0 = time.Date(2026, 12, 27, 2, 0, 0, 0, time.UTC)

// fixture is the real schedule: teams 1-4 (A-D), players teamID*10+n.
func fixture() Data {
	d := Data{Events: map[int64][]Event{}, Shootouts: map[int64]Shootout{}, RankBonuses: map[int64]int{}}
	for i := int64(1); i <= 4; i++ {
		d.Teams = append(d.Teams, Team{ID: i})
		for j := int64(0); j < 3; j++ {
			d.Players = append(d.Players, Player{ID: i*10 + j, TeamID: i})
		}
	}
	pairs := [][2]int64{{1, 2}, {3, 4}, {1, 3}, {2, 4}, {2, 3}, {1, 4}, {3, 2}, {4, 1}, {2, 1}, {4, 3}, {4, 2}, {3, 1}}
	for i, p := range pairs {
		d.Matches = append(d.Matches, Match{ID: int64(i + 1), Number: i + 1, Stage: StageLeague, Round: i/2 + 1,
			HomeTeamID: p[0], AwayTeamID: p[1], Periods: 1, PeriodSeconds: 600, Status: StatusScheduled})
	}
	d.Matches = append(d.Matches,
		Match{ID: 13, Number: 13, Stage: StageSF1, HomeSlot: "league:1", AwaySlot: "league:2", Status: StatusScheduled},
		Match{ID: 14, Number: 14, Stage: StageSF2, HomeSlot: "loser:13", AwaySlot: "league:3", Status: StatusScheduled},
		Match{ID: 15, Number: 15, Stage: StageFinal, HomeSlot: "winner:13", AwaySlot: "winner:14", Status: StatusScheduled})
	return d
}

func play(d *Data, number, h, a int) {
	m := &d.Matches[number-1]
	m.Status = StatusConfirmed
	d.Events[m.ID] = nil
	for i := 0; i < h; i++ {
		d.Events[m.ID] = append(d.Events[m.ID], Event{Kind: KindGoal, TeamID: m.HomeTeamID})
	}
	for i := 0; i < a; i++ {
		d.Events[m.ID] = append(d.Events[m.ID], Event{Kind: KindGoal, TeamID: m.AwayTeamID})
	}
}

func ranking(rows []StandingRow) []int64 {
	var ids []int64
	for _, r := range rows {
		ids = append(ids, r.TeamID)
	}
	return ids
}

func wantRank(t *testing.T, rows []StandingRow, want ...int64) {
	t.Helper()
	if got := ranking(rows); !reflect.DeepEqual(got, want) {
		t.Fatalf("ranking = %v, want %v (%+v)", got, want, rows)
	}
}

func TestStandingsTiebreakers(t *testing.T) {
	t.Run("goal difference then goals scored", func(t *testing.T) {
		d := fixture()
		play(&d, 1, 0, 2) // B beats A by 2
		play(&d, 2, 3, 1) // C beats D by 2, more goals
		wantRank(t, Standings(d, StandingsOptions{}), 3, 2, 4, 1)
	})
	t.Run("head to head", func(t *testing.T) {
		d := fixture()
		play(&d, 1, 0, 1) // B beats A
		play(&d, 6, 1, 0) // A beats D
		play(&d, 4, 0, 1) // D beats B
		play(&d, 11, 0, 0)
		play(&d, 8, 0, 0)
		// A: W L D, 1-1, 4 pts; B: W L D, 1-1, 4 pts; D: 1-1, W L D D
		rows := Standings(d, StandingsOptions{})
		if rows[0].TeamID != 4 || rows[1].TeamID != 2 || rows[2].TeamID != 1 {
			t.Fatalf("got %v", ranking(rows))
		}
		if rows[1].TieUnresolved {
			t.Fatal("head-to-head should have settled it")
		}
	})
	t.Run("three-way cycle needs shootout bonus", func(t *testing.T) {
		d := fixture()
		play(&d, 1, 1, 0) // A>B
		play(&d, 5, 1, 0) // B>C
		play(&d, 3, 0, 1) // C>A
		rows := Standings(d, StandingsOptions{})
		for _, r := range rows[:3] {
			if !r.TieUnresolved {
				t.Fatalf("expected unresolved: %+v", r)
			}
		}
		d.RankBonuses = map[int64]int{3: 3, 1: 2, 2: 1}
		rows = Standings(d, StandingsOptions{})
		wantRank(t, rows, 3, 1, 2, 4)
		if rows[0].TieUnresolved {
			t.Fatal("bonus should resolve the tie")
		}
	})
	t.Run("rounds and provisional", func(t *testing.T) {
		d := fixture()
		play(&d, 1, 1, 0)
		play(&d, 3, 0, 5)
		d.Matches[2].Status = StatusLive
		if r := Standings(d, StandingsOptions{}); r[0].TeamID != 1 || r[0].Live {
			t.Fatalf("live match leaked: %+v", r[0])
		}
		if r := Standings(d, StandingsOptions{IncludeProvisional: true}); r[0].TeamID != 3 || !r[0].Live {
			t.Fatalf("provisional missing: %+v", r[0])
		}
		if r := Standings(d, StandingsOptions{UpToRound: 1, IncludeProvisional: true}); r[0].TeamID != 1 {
			t.Fatalf("round filter: %+v", r[0])
		}
	})
}

// playLeague makes the final ranking A, B, C, D.
func playLeague(d *Data) {
	for i := range d.Matches[:12] {
		m := d.Matches[i]
		if m.HomeTeamID < m.AwayTeamID {
			play(d, m.Number, 1, 0)
		} else {
			play(d, m.Number, 0, 1)
		}
	}
}

func TestBracket(t *testing.T) {
	d := fixture()
	play(&d, 1, 1, 0)
	_, s := ResolveSlots(d)
	if s[13].Home.TeamID != 0 || s[13].Home.HintID != 1 {
		t.Fatalf("expected only a hint: %+v", s[13].Home)
	}

	playLeague(&d)
	r, _ := ResolveSlots(d)
	if r.Matches[12].HomeTeamID != 1 || r.Matches[12].AwayTeamID != 2 || r.Matches[13].AwayTeamID != 3 {
		t.Fatalf("league places: %+v", r.Matches[12:])
	}
	if r.Matches[13].HomeTeamID != 0 {
		t.Fatal("SF2 home must wait for SF1")
	}

	// SF1 is drawn and B wins on penalties: B to the final, A to SF2.
	d.Matches[12].Status = StatusConfirmed
	if !NeedsShootout(r.Matches[12], nil, nil) {
		t.Fatal("level knockout needs a shootout")
	}
	d.Shootouts[13] = Shootout{Home: 2, Away: 3}
	r, _ = ResolveSlots(d)
	if r.Matches[13].HomeTeamID != 1 || r.Matches[14].HomeTeamID != 2 {
		t.Fatalf("after SF1: %+v", r.Matches[13:])
	}

	// A team locked at kick-off survives a later league correction.
	d.Matches[12].HomeTeamID, d.Matches[12].AwayTeamID = 1, 2
	play(&d, 1, 0, 9)
	r, _ = ResolveSlots(d)
	if r.Matches[12].HomeTeamID != 1 {
		t.Fatal("locked team was reshuffled")
	}
}

func TestSuspensions(t *testing.T) {
	d := fixture()
	d.Events[1] = []Event{
		{Kind: KindCard, TeamID: 1, PlayerID: 10, CardColor: CardYellow},
		{Kind: KindCard, TeamID: 1, PlayerID: 11, CardColor: CardYellow},
		{Kind: KindCard, TeamID: 1, PlayerID: 10, CardColor: CardYellow},
		{Kind: KindCard, TeamID: 2, PlayerID: 20, CardColor: CardRed},
	}
	want := map[int64][]int64{3: {10}, 4: {20}}
	if got := Suspensions(d); !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v want %v", got, want)
	}
}

func TestStats(t *testing.T) {
	d := fixture()
	d.Matches[0].Status = StatusConfirmed
	d.Events[1] = []Event{
		{Kind: KindGoal, TeamID: 1, PlayerID: 10, AssistID: 11},
		{Kind: KindGoal, TeamID: 1, PlayerID: 20, GoalType: GoalOwnGoal},
		{Kind: KindGoal, TeamID: 1},
	}
	players, teams := Stats(d)
	if players[0].PlayerID != 10 || players[0].Goals != 1 || players[1].PlayerID != 11 {
		t.Fatalf("scorers: %+v", players[:2])
	}
	for _, p := range players {
		if p.PlayerID == 20 && (p.Goals != 0 || p.OwnGoals != 1) {
			t.Fatalf("own goal credited: %+v", p)
		}
	}
	if teams[0].GF != 3 || teams[0].CleanSheets != 1 || teams[1].CleanSheets != 0 {
		t.Fatalf("teams: %+v", teams)
	}
}

func TestClock(t *testing.T) {
	m := Match{Periods: 2, PeriodSeconds: 420, BreakSeconds: 60}
	at := func(s int) time.Time { return t0.Add(time.Duration(s) * time.Second) }
	c := FoldClock(m, []ClockEvent{
		{Kind: ClockStart, At: at(0)},
		{Kind: ClockStop, At: at(100)},
		{Kind: ClockStart, At: at(160)}, // a minute lost to an injury
	})
	if got := c.ElapsedMs(at(200)); got != 140_000 {
		t.Fatalf("elapsed = %d", got)
	}
	c, err := c.Apply(ClockEndPeriod, at(503), 60) // 443s played: 23s extra
	if err != nil || c.Phase != PhaseBreak || c.ExtraMs[0] != 23_000 || !c.BreakEndsAt.Equal(at(563)) {
		t.Fatalf("break: %+v %v", c, err)
	}
	if _, err := c.Apply(ClockReset, at(510), 60); !errors.Is(err, ErrClockAction) {
		t.Fatal("reset during the break must be refused")
	}
	c, _ = c.Apply(ClockStart, at(570), 60)
	c, _ = c.Apply(ClockReset, at(580), 60)
	if c.Period != 2 || c.Phase != PhaseRunning || c.ElapsedMs(at(590)) != 10_000 {
		t.Fatalf("reset: %+v", c)
	}
	c, _ = c.Apply(ClockEndPeriod, at(700), 60)
	if c.Phase != PhaseFinished || fmt.Sprint(c.ExtraMs) != "[23000 0]" {
		t.Fatalf("finish: %+v", c)
	}
	if _, err := c.Apply(ClockStart, at(710), 60); err == nil {
		t.Fatal("start after full time must be refused")
	}
}

// The page reads extraMs as a list, so it must never turn into JSON null.
func TestClockExtraIsNeverNull(t *testing.T) {
	c := NewClock(Match{Periods: 2, PeriodSeconds: 420})
	for i, k := range []ClockAction{ClockStart, ClockStop, ClockStart, ClockReset, ClockEndPeriod, ClockStart, ClockEndPeriod} {
		var err error
		if c, err = c.Apply(k, t0.Add(time.Duration(i)*time.Minute), 60); err != nil {
			t.Fatal(err)
		}
		if c.ExtraMs == nil {
			t.Fatalf("ExtraMs is nil after %s", k)
		}
	}
}

func TestMinuteLabel(t *testing.T) {
	for _, c := range []struct {
		period int
		ms     int64
		secs   int
		want   string
	}{{1, 0, 600, "1'"}, {1, 599_999, 600, "10'"}, {1, 600_000, 600, "10+1'"}, {2, 65_000, 420, "9'"}, {2, 430_000, 420, "14+1'"}} {
		if got := MinuteLabel(c.period, c.ms, c.secs); got != c.want {
			t.Errorf("got %s want %s", got, c.want)
		}
	}
}
