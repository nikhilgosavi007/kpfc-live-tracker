import { useEffect, useState } from 'react'
import type { CardReason, Clock, GoalType, Match, Snapshot } from './types'

export const fmtTime = (iso: string, tz: string) =>
  new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: tz }).format(new Date(iso))

export const mmss = (ms: number) => {
  const t = Math.max(0, Math.floor(ms / 1000))
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}
const short = (ms: number) => mmss(ms).replace(/^0/, '')

/** Current time on the server's clock, ticking while active. */
export function useServerNow(s: Snapshot, active = true) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!active) return
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 200)
    return () => clearInterval(t)
  }, [active])
  return now + s.offset
}

export const elapsedMs = (c: Clock, now: number) =>
  c.accumulatedMs + (c.phase === 'running' && c.runningSince ? Math.max(0, now - Date.parse(c.runningSince)) : 0)

export interface ClockText { main: string; extra?: string; note?: string }

export function clockText(m: Match, now: number): ClockText {
  const c = m.clock
  if (m.status === 'confirmed' || c.phase === 'finished') return { main: 'Full time' }
  if (c.phase === 'break') return { main: 'Half time', note: `Restart in ${short(Date.parse(c.breakEndsAt!) - now)}` }
  const e = elapsedMs(c, now)
  const base = (c.period - 1) * c.periodMs
  return {
    main: mmss(base + Math.min(e, c.periodMs)),
    extra: e >= c.periodMs ? '+' + short(e - c.periodMs) : undefined,
    note: c.phase === 'paused' ? 'Clock stopped' : c.periods > 1 && c.phase === 'running' ? (c.period === 1 ? 'First half' : 'Second half') : undefined,
  }
}

export const stageName = (m: Match) =>
  ({ league: `Round ${m.round}`, sf1: 'Semi-final 1', sf2: 'Semi-final 2', final: 'Final' })[m.stage]

export const slotName = (label: string) =>
  ({ '1st': '1st in table', '2nd': '2nd in table', '3rd': '3rd in table', 'SF1 winner': 'Winner of semi-final 1', 'SF1 loser': 'Runner-up of semi-final 1', 'SF2 winner': 'Winner of semi-final 2' })[label] ?? label

export const goalTypes: Record<GoalType, string> = { open_play: 'Open play', corner: 'Corner', penalty: 'Penalty', own_goal: 'Own goal' }
export const cardReasons: Record<CardReason, string> = {
  rough: 'Rough play', dissent: 'Dissent', unsporting: 'Unsporting', violence: 'Violence', abuse: 'Abusive language',
}
export const signed = (n: number) => (n > 0 ? '+' + n : String(n).replace('-', '−'))
export const minutes = (ms: number) => short(ms)
