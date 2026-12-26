// Package domain holds the pure tournament logic: clock, scores, standings,
// bracket resolution, suspensions and stats. Nothing here touches the
// database or HTTP, so everything is computed from plain values and is
// unit-testable.
package domain

import "time"

type Stage string

const (
	StageLeague Stage = "league"
	StageSF1    Stage = "sf1"
	StageSF2    Stage = "sf2"
	StageFinal  Stage = "final"
)

func (s Stage) IsKnockout() bool { return s != StageLeague }

type Status string

const (
	StatusScheduled Status = "scheduled"
	StatusLive      Status = "live"
	StatusEnded     Status = "ended"
	StatusConfirmed Status = "confirmed"
)

type Team struct {
	ID          int64
	Code        string
	Name        string
	JerseyColor string
	ColorHex    string
	SortOrder   int
}

type Player struct {
	ID              int64
	TeamID          int64
	Name            string
	IsCaptain       bool
	AddedOnMatchDay bool
	SortOrder       int
}

type Match struct {
	ID             int64
	Number         int
	Stage          Stage
	Round          int // 0 for knockout
	HomeSlot       string
	AwaySlot       string
	HomeTeamID     int64 // 0 = not yet known
	AwayTeamID     int64
	HomeEnd        string
	AwayEnd        string
	ScheduledStart time.Time
	ScheduledEnd   time.Time
	Periods        int
	PeriodSeconds  int
	BreakSeconds   int
	Status         Status
}

type EventKind string

const (
	KindGoal EventKind = "goal"
	KindCard EventKind = "card"
)

const (
	GoalOpenPlay = "open_play"
	GoalCorner   = "corner"
	GoalPenalty  = "penalty"
	GoalOwnGoal  = "own_goal"

	CardYellow = "yellow"
	CardRed    = "red"
)

// Event is a goal or card. For goals TeamID is the team credited with the
// goal (for an own goal, the team that benefits). PlayerID 0 = unknown player.
type Event struct {
	ID         string
	MatchID    int64
	Kind       EventKind
	TeamID     int64
	PlayerID   int64
	AssistID   int64
	GoalType   string
	CardColor  string
	CardReason string
	Period     int
	ClockMs    int64
	CreatedAt  time.Time
}

func (e Event) IsOwnGoal() bool { return e.Kind == KindGoal && e.GoalType == GoalOwnGoal }

type ClockAction string

const (
	ClockStart     ClockAction = "start"
	ClockStop      ClockAction = "stop"
	ClockReset     ClockAction = "reset"
	ClockEndPeriod ClockAction = "end_period"
)

type ClockEvent struct {
	Period int
	Kind   ClockAction
	At     time.Time
}

type Shootout struct {
	Home int
	Away int
}

// Data is everything needed to compute a tournament view. Events must exclude
// voided rows.
type Data struct {
	Teams       []Team
	Players     []Player
	Matches     []Match // sorted by Number
	Events      map[int64][]Event
	Clocks      map[int64][]ClockEvent
	Shootouts   map[int64]Shootout
	RankBonuses map[int64]int // team -> manual tiebreak bonus (higher ranks first)
}
