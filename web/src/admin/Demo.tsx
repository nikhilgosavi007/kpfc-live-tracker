import { useCallback, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { SnapshotContext, useData } from '../api'
import type { Match, MatchEvent, Snapshot } from '../types'
import { Tour, type TourStep } from '../tour/Tour'
import { smallBtn } from '../ui'
import { elapsedMs } from '../util'
import { MatchConsole } from './Console'
import { OrganiserBar } from './Nav'
import { KitContext, type Act } from './kit'

/** A pretend match between the first two teams. It exists only in this component. */
function pretend(s: Snapshot): Snapshot {
  const copy = structuredClone(s)
  const [a, b] = copy.teams
  const now = new Date().toISOString()
  const match: Match = {
    id: -1, number: 1, stage: 'league', round: 1, status: 'scheduled',
    home: { ref: '', label: '', teamId: a.id }, away: { ref: '', label: '', teamId: b.id }, homeEnd: 'Gym', awayEnd: 'Tower',
    scheduledStart: now, scheduledEnd: now, homeScore: 0, awayScore: 0, needsShootout: false,
    clock: { phase: 'pre', period: 1, periods: 1, periodMs: 600_000, accumulatedMs: 0, extraMs: [] },
    events: [], sentOff: [], suspended: [],
  }
  return { ...copy, matches: [match], offset: 0 }
}

/** Does locally what the server would do. No request is ever made from here. */
function apply(s: Snapshot, method: string, path: string, body: Record<string, unknown> = {}): Snapshot {
  const next = structuredClone(s)
  const m = next.matches[0], c = m.clock
  const at = Date.now() - Number(body.agoMs ?? 0)
  const last = path.split('/').at(-1)!
  if (last === 'clock') {
    if (body.action === 'start') {
      c.phase = 'running'
      c.runningSince = new Date(at).toISOString()
      c.kickedOffAt ??= c.runningSince
      m.status = 'live'
    } else if (body.action === 'reset') {
      c.accumulatedMs = 0
      if (c.runningSince) c.runningSince = new Date(at).toISOString()
    } else {
      c.accumulatedMs = elapsedMs(c, at)
      c.runningSince = undefined
      c.phase = 'paused'
      if (body.action === 'end_period') {
        c.phase = 'finished'
        c.extraMs = [Math.max(0, c.accumulatedMs - c.periodMs)]
        m.status = 'ended'
      }
    }
  } else if (last === 'events') {
    const min = Math.floor(elapsedMs(c, at) / 60_000) + 1
    m.events.push({ ...(body as unknown as MatchEvent), minute: min > 10 ? `10+${min - 10}'` : `${min}'` })
  } else if (path.startsWith('/admin/events/')) {
    if (method === 'DELETE') m.events = m.events.filter((e) => e.id !== last)
    else {
      const { minute, ...rest } = body
      m.events = m.events.map((e) => (e.id === last ? { ...e, ...rest, minute: minute ? `${minute}'` : e.minute } : e))
    }
  } else if (last === 'confirm') m.status = 'confirmed'
  else if (last === 'players') {
    const team = next.teams.find((t) => t.id === Number(path.split('/')[3]))!
    team.players.push({ id: -1 - next.teams.flatMap((t) => t.players).length, name: String(body.name), isCaptain: false, added: true })
  } else if (method === 'PATCH') m.scheduledStart = String(body.scheduledStart)

  const goals = (team?: number) => m.events.filter((e) => e.kind === 'goal' && e.teamId === team).length
  m.homeScore = goals(m.home.teamId)
  m.awayScore = goals(m.away.teamId)
  const cards = m.events.filter((e) => e.kind === 'card' && e.playerId)
  m.sentOff = [...new Set(cards.filter((e) => e.cardColor === 'red' || cards.filter((x) => x.playerId === e.playerId && x.cardColor === 'yellow').length > 1).map((e) => e.playerId!))]
  return next
}

// `panel` marks steps inside a slide-up panel. Back skips over them to the step that opened it.
type DemoStep = TourStep & { panel?: boolean; clockTo?: number }

function makeSteps(home: string, away: string): DemoStep[] {
  return [
    { art: 'whistle', title: 'Run a match from your phone', body: 'We\'ll play a pretend match together. Nothing here is saved. Tap Next and watch, or tap the highlighted button yourself.', next: 'Start' },
    { target: 'kickoff', press: 'kickoff', art: 'whistle', title: 'Kick off', body: 'Tap this on the referee\'s whistle. The clock starts for everyone watching.' },
    { target: 'clock', art: 'clock', title: 'You keep the time', body: 'This is the official match clock. It keeps running even if your phone locks.' },
    { target: 'goal-home', press: 'goal-home', art: 'ball', title: `${home} score!`, body: 'Each team has its own Goal button in its jersey colour. Tap it straight away: the minute is taken from this tap.' },
    { target: 'player', press: 'player', panel: true, art: 'shirts', title: 'Who scored?', body: 'Tap the player and the goal is saved. Not sure who it was? Use Unknown player and fix it later.' },
    { target: 'details', press: 'done', panel: true, art: 'check', title: 'Add details, or don\'t', body: 'How it was scored and the assist are optional. In a real match this closes by itself after 4 seconds.' },
    { target: 'card-away', art: 'cards', title: 'Yellow and red cards', body: `Works the same way: tap Card on the ${away} side, choose the colour, then the player. Two yellows count as a red.` },
    { target: 'edit', art: 'pencil', title: 'Made a mistake?', body: 'Tap Edit next to any goal or card to change the player, the minute, or delete it.' },
    { target: 'clock-buttons', art: 'pause', title: 'Try not to pause', body: 'For short stops, let the clock run and play the lost time as extra time at the end. Pause is only for a long break, such as a serious injury.' },
    { target: 'clock', clockTo: 597_000, art: 'extra', title: 'When time is up', body: 'Your phone beeps at 10:00. The clock then counts extra time in orange and saves it for you.' },
    { target: 'end', press: 'end', art: 'whistle', title: 'Final whistle', body: 'Tap End match when the referee blows, not when the clock says so.' },
    { target: 'yes', press: 'yes', panel: true, art: 'whistle', title: 'It asks once more', body: 'You can\'t restart the clock after this, so there is a second tap.' },
    { target: 'confirm', press: 'confirm', art: 'check', title: 'Check and confirm', body: 'In a real match this confirms itself after 3 seconds and opens the next one. Something wrong? Touch the screen to stop it, then fix it.' },
    { target: 'bar', art: 'table', title: 'Table and stats', body: 'Look at the table, knockout and stats whenever you like. The clock keeps running, and Match brings you back.' },
    { art: 'crest', title: 'You\'re ready', body: 'Semi-finals and the final add half-time and, if level, a penalty shootout. The app leads you through both. Keep your sound on. To try it alone, use Practice mode under Tools.', next: 'Go to matches' },
  ]
}

const SEEN = 'organiser-tour-seen'
export const tourSeen = () => { try { return !!localStorage.getItem(SEEN) } catch { return false } }

export function Demo() {
  const { s: real } = useData()
  const go = useNavigate()
  const [s, setS] = useState(() => pretend(real))
  const latest = useRef(s)
  const [index, setIndex] = useState(0)
  const [round, setRound] = useState(0) // remounts the console when going back
  const [steps] = useState(() => makeSteps(real.teams[0].name, real.teams[1].name))
  const history = useRef<Snapshot[]>([s])

  const update = useCallback((next: Snapshot) => { latest.current = next; setS(next) }, [])
  const act = useCallback(async (method: string, path: string, body?: unknown) => {
    const next = apply(latest.current, method, path, body as Record<string, unknown>)
    update(next)
    return path.endsWith('/players') ? { id: next.teams.find((t) => t.id === Number(path.split('/')[3]))!.players.at(-1)!.id } : {}
  }, [update]) as Act
  const kit = useMemo(() => ({ act, busy: false, demo: true }), [act])

  const enter = (i: number) => {
    history.current[i] = latest.current
    const to = steps[i].clockTo
    if (to) {
      const c = structuredClone(latest.current)
      c.matches[0].clock.accumulatedMs = to
      c.matches[0].clock.runningSince = new Date(Date.now() + 1200).toISOString()
      update(c)
    }
    setIndex(i)
  }
  const back = (from: number) => {
    let i = from - 1
    while (i > 0 && steps[i].panel) i--
    update(history.current[i] ?? latest.current)
    setRound((n) => n + 1)
    enter(i)
  }

  return (
    <div className="mx-auto max-w-lg px-4 pt-4 pb-32">
      <SnapshotContext value={s}>
        <KitContext value={kit}><MatchConsole key={round} m={s.matches[0]} onConfirmed={() => {}} /><OrganiserBar /></KitContext>
      </SnapshotContext>
      <Tour steps={steps} index={index} onIndex={enter} onBack={back} onClose={() => { try { localStorage.setItem(SEEN, '1') } catch { /* private mode */ } go('/admin') }} />
    </div>
  )
}

export function DemoButton() {
  return (
    <Link to="/admin/demo" className={`${smallBtn} min-h-16 w-full justify-between text-left`}>
      <span><span className="block text-lg">Learn how it works</span><span className="block text-sm font-normal text-dim">A guided tour with a pretend match</span></span>
      <span className="font-display text-xl">Start</span>
    </Link>
  )
}
