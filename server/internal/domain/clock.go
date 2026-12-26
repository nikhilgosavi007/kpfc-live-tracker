package domain

import (
	"errors"
	"fmt"
	"time"
)

type ClockPhase string

const (
	PhasePre      ClockPhase = "pre"      // not kicked off
	PhaseRunning  ClockPhase = "running"  // clock ticking
	PhasePaused   ClockPhase = "paused"   // stopped mid-period
	PhaseBreak    ClockPhase = "break"    // between periods (half-time)
	PhaseFinished ClockPhase = "finished" // last period ended
)

// ClockState is the match clock folded from its clock events. The clock counts
// up from 0 in each period; time past PeriodMs is extra time.
type ClockState struct {
	Phase         ClockPhase `json:"phase"`
	Period        int        `json:"period"`
	Periods       int        `json:"periods"`
	PeriodMs      int64      `json:"periodMs"`
	AccumulatedMs int64      `json:"accumulatedMs"`          // elapsed in current period, excluding the running stretch
	RunningSince  *time.Time `json:"runningSince,omitempty"` // set when running
	ExtraMs       []int64    `json:"extraMs"`                // extra time of each completed period
	BreakEndsAt   *time.Time `json:"breakEndsAt,omitempty"`
	KickedOffAt   *time.Time `json:"kickedOffAt,omitempty"`
	FinishedAt    *time.Time `json:"finishedAt,omitempty"`
}

var ErrClockAction = errors.New("clock action not allowed")

func NewClock(m Match) ClockState {
	return ClockState{
		Phase:    PhasePre,
		Period:   1,
		Periods:  m.Periods,
		PeriodMs: int64(m.PeriodSeconds) * 1000,
		ExtraMs:  []int64{},
	}
}

// ElapsedMs is the elapsed time in the current period at instant now.
func (c ClockState) ElapsedMs(now time.Time) int64 {
	if c.Phase == PhaseRunning && c.RunningSince != nil {
		d := now.Sub(*c.RunningSince).Milliseconds()
		if d < 0 {
			d = 0
		}
		return c.AccumulatedMs + d
	}
	return c.AccumulatedMs
}

// Apply returns the state after action, or ErrClockAction if the action is not
// valid in the current phase.
func (c ClockState) Apply(kind ClockAction, at time.Time, breakSeconds int) (ClockState, error) {
	n := c
	n.ExtraMs = append([]int64{}, c.ExtraMs...) // never nil: it would become JSON null
	switch kind {
	case ClockStart:
		switch c.Phase {
		case PhasePre:
			n.Phase, n.Period, n.AccumulatedMs = PhaseRunning, 1, 0
			n.KickedOffAt = &at
		case PhasePaused:
			n.Phase = PhaseRunning
		case PhaseBreak:
			n.Phase, n.Period, n.AccumulatedMs = PhaseRunning, c.Period+1, 0
			n.BreakEndsAt = nil
		default:
			return c, fmt.Errorf("%w: cannot start while %s", ErrClockAction, c.Phase)
		}
		n.RunningSince = &at
	case ClockStop:
		if c.Phase != PhaseRunning {
			return c, fmt.Errorf("%w: clock is not running", ErrClockAction)
		}
		n.AccumulatedMs = c.ElapsedMs(at)
		n.Phase, n.RunningSince = PhasePaused, nil
	case ClockReset:
		switch c.Phase {
		case PhaseRunning:
			n.AccumulatedMs, n.RunningSince = 0, &at
		case PhasePaused:
			n.AccumulatedMs = 0
		default:
			return c, fmt.Errorf("%w: cannot reset while %s", ErrClockAction, c.Phase)
		}
	case ClockEndPeriod:
		if c.Phase != PhaseRunning && c.Phase != PhasePaused {
			return c, fmt.Errorf("%w: no period in progress", ErrClockAction)
		}
		elapsed := c.ElapsedMs(at)
		extra := elapsed - c.PeriodMs
		if extra < 0 {
			extra = 0
		}
		n.ExtraMs = append(n.ExtraMs, extra)
		n.AccumulatedMs, n.RunningSince = elapsed, nil
		if c.Period >= c.Periods {
			n.Phase = PhaseFinished
			n.FinishedAt = &at
		} else {
			n.Phase = PhaseBreak
			end := at.Add(time.Duration(breakSeconds) * time.Second)
			n.BreakEndsAt = &end
		}
	default:
		return c, fmt.Errorf("%w: unknown action %q", ErrClockAction, kind)
	}
	return n, nil
}

// FoldClock replays clock events. Invalid events (should not exist because the
// server validates before insert) are skipped.
func FoldClock(m Match, events []ClockEvent) ClockState {
	c := NewClock(m)
	for _, e := range events {
		if next, err := c.Apply(e.Kind, e.At, m.BreakSeconds); err == nil {
			c = next
		}
	}
	return c
}

// MinuteLabel renders a football minute for an instant in a period, e.g.
// "4'", "10+1'", or "9'" for the 2nd minute of the 2nd half of a 7-min half.
func MinuteLabel(period int, clockMs int64, periodSeconds int) string {
	periodMs := int64(periodSeconds) * 1000
	periodMin := int64(periodSeconds / 60)
	base := int64(period-1) * periodMin
	if clockMs < periodMs {
		return fmt.Sprintf("%d'", base+clockMs/60000+1)
	}
	return fmt.Sprintf("%d+%d'", base+periodMin, (clockMs-periodMs)/60000+1)
}
