import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { SnapshotContext, useData } from '../api'
import type { Match, MatchEvent, Snapshot } from '../types'
import { rows, smallBtn } from '../ui'
import { elapsedMs } from '../util'
import { MatchConsole } from './Console'
import { btn, KitContext, primary, type Act } from './kit'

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

interface View { m: Match; sheet: boolean; opened: boolean; timeUp: boolean }
interface Step { target: string; text: (v: View) => string; done: (v: View) => boolean }

function makeSteps(home: string, away: string): Step[] {
  const has = (m: Match, kind: string) => m.events.some((e) => e.kind === kind)
  return [
    { target: 'kickoff', text: () => 'The referee blows the whistle. Tap Kick off to start the clock.', done: ({ m }) => m.status !== 'scheduled' },
    { target: 'goal-home', text: ({ sheet }) => (sheet ? 'Now tap the player who scored. That saves the goal.' : `${home} score! Tap their Goal button.`), done: ({ m }) => has(m, 'goal') },
    { target: 'done', text: () => 'Saved. You can add how it was scored and the assist, or skip it. This closes by itself after 4 seconds.', done: ({ sheet }) => !sheet },
    {
      target: 'card-away', done: ({ m, sheet }) => has(m, 'card') && !sheet,
      text: ({ m, sheet }) => (has(m, 'card') ? 'Saved. The reason is optional. Two yellows count as a red automatically.' : sheet ? 'Pick the colour, then the player.' : `A ${away} player gets a card. Tap Card on their side.`),
    },
    { target: 'edit', text: ({ sheet }) => (sheet ? 'Change what you like and save, or delete the entry. Or just close this.' : 'Made a mistake? Tap Edit next to any goal or card.'), done: ({ opened, sheet }) => opened && !sheet },
    { target: 'stop', text: ({ sheet }) => (sheet ? 'It asks first, so a slip of the thumb can\'t stop the match.' : 'A player is hurt and play stops. Tap Stop.'), done: ({ m }) => m.clock.phase === 'paused' },
    { target: 'resume', text: () => 'Play starts again. Tap Resume.', done: ({ m }) => m.clock.phase === 'running' },
    { target: 'clock', text: ({ timeUp }) => (timeUp ? 'Time is up. The orange number is extra time, saved for you.' : 'We moved the clock forward. Watch what happens at 10:00.'), done: () => false },
    { target: 'end', text: ({ sheet }) => (sheet ? 'Tap End match to finish.' : 'The referee blows the final whistle. Tap End match.'), done: ({ m }) => m.status === 'ended' },
    { target: 'confirm', text: () => 'Check the score, then tap Confirm result. Only then does the table change for everyone.', done: ({ m }) => m.status === 'confirmed' },
  ]
}
const CLOCK = 7, END = 8 // steps that need special handling

export function Demo() {
  const { s: real } = useData()
  const [run, setRun] = useState(0)
  return <DemoRun key={run} start={real} again={() => setRun(run + 1)} />
}

function DemoRun({ start, again }: { start: Snapshot; again: () => void }) {
  const [s, setS] = useState(() => pretend(start))
  const latest = useRef(s)
  const box = useRef<HTMLDivElement>(null)
  const guide = useRef<HTMLDivElement>(null)
  const [sheet, setSheet] = useState(false)
  const [step, setStep] = useState(0)
  const [opened, setOpened] = useState(false)
  const steps = useMemo(() => makeSteps(start.teams[0].name, start.teams[1].name), [start])
  const m = s.matches[0]
  const [timeUp, setTimeUp] = useState(false)
  const view = { m, sheet, opened, timeUp }

  const update = useCallback((next: Snapshot) => { latest.current = next; setS(next) }, [])
  const act = useCallback(async (method: string, path: string, body?: unknown) => {
    const next = apply(latest.current, method, path, body as Record<string, unknown>)
    update(next)
    return path.endsWith('/players') ? { id: next.teams.find((t) => t.id === Number(path.split('/')[3]))!.players.at(-1)!.id } : {}
  }, [update]) as Act
  const kit = useMemo(() => ({ act, busy: false }), [act])

  // Notice panels opening and closing, and keep the guide above them.
  useEffect(() => {
    const look = () => {
      const open = !!box.current?.querySelector('dialog[open]:not([data-closing])')
      setSheet(open)
      if (open) setOpened(true)
    }
    const w = new MutationObserver(look)
    w.observe(box.current!, { subtree: true, childList: true, attributes: true, attributeFilter: ['open', 'data-closing'] })
    return () => w.disconnect()
  }, [])
  useLayoutEffect(() => {
    const g = guide.current
    if (!g?.showPopover) return
    if (g.matches(':popover-open')) g.hidePopover()
    g.showPopover()
  }, [sheet, m.status])

  // Leave room for the guide, whatever its height.
  useLayoutEffect(() => {
    const g = guide.current
    if (!g) return
    const fit = () => box.current?.style.setProperty('--guide', `${g.offsetHeight + 16}px`)
    fit()
    const w = new ResizeObserver(fit)
    w.observe(g)
    return () => w.disconnect()
  }, [])

  const finished = step >= steps.length
  const passed = !finished && steps[step].done(view)
  // Ending early is fine: skip straight to confirming.
  const jump = step < END && (m.status === 'ended' || m.status === 'confirmed')
  useEffect(() => {
    if (!passed && !jump) return
    const next = jump ? END + 1 : step + 1
    setStep(next)
    setOpened(false)
    if (next === CLOCK) {
      const c = structuredClone(latest.current)
      c.matches[0].clock.accumulatedMs = 596_000
      c.matches[0].clock.runningSince = new Date().toISOString()
      update(c)
    }
  }, [passed, jump, step, update])

  // The clock step runs by itself: 4 seconds to 10:00, then time to read what happened.
  useEffect(() => {
    if (step !== CLOCK) return
    const a = setTimeout(() => setTimeUp(true), 4_200)
    const b = setTimeout(() => setStep((n) => (n === CLOCK ? END : n)), 10_000)
    return () => { clearTimeout(a); clearTimeout(b) }
  }, [step])

  const target = finished ? '' : steps[step].target
  useEffect(() => {
    if (!target || sheet) return
    const t = setTimeout(() => box.current?.querySelector(`[data-tour="${target}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 250)
    return () => clearTimeout(t)
  }, [target, sheet])

  if (finished) {
    return (
      <main className="mx-auto max-w-lg px-4 pt-10 pb-24">
        <h1 className="text-4xl font-bold">You're ready</h1>
        <p className="mt-2 text-lg text-dim">That was a whole match. Nothing from the demo was saved.</p>
        <h2 className="mt-7 text-2xl">Good to know</h2>
        <ul className="mt-2 list-disc space-y-2 pl-5">
          <li>After you confirm a result, the next match opens by itself.</li>
          <li>Semi-finals and the final have two halves, with a countdown for the break.</li>
          <li>If a knockout match ends level, it asks for the penalty shootout score.</li>
          <li>To fix a confirmed result, open the match and tap "Reopen to correct it".</li>
          <li>Keep your phone's sound on to hear when time is up.</li>
          <li>A red "Not saved" message means the entry didn't go through. Enter it again.</li>
        </ul>
        <div className="mt-8 space-y-4">
          <Link to="/admin" className={`${primary} grid place-items-center`}>Go to the matches</Link>
          <button onClick={again} className={`${btn} w-full`}>Do the demo again</button>
        </div>
      </main>
    )
  }

  return (
    <>
      <style>{`[data-tour="${target}"]{outline:4px solid var(--amber);outline-offset:4px;animation:tour 1.2s ease-in-out infinite}`}</style>
      <div ref={guide} popover="manual" className="fixed inset-x-0 top-0 bottom-auto z-40 m-0 w-full max-w-none border-0 bg-transparent p-2 text-[#0b1636]">
        <div className="mx-auto max-w-lg rounded-xl bg-[#ffd23b] p-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-semibold">Demo, step {step + 1} of {steps.length}. Nothing is saved.</span>
            {!sheet && <Link to="/admin" className="-my-1 min-h-11 content-center px-2 font-semibold underline underline-offset-4">Leave</Link>}
          </div>
          <p aria-live="polite" className="mt-1 text-lg leading-snug font-semibold">{steps[step].text(view)}</p>
        </div>
      </div>
      <div ref={box} className="demo mx-auto max-w-lg px-4 pb-24">
        <SnapshotContext value={s}>
          <KitContext value={kit}>
            <MatchConsole m={m} onConfirmed={() => {}} />
          </KitContext>
        </SnapshotContext>
      </div>
    </>
  )
}

export function DemoButton() {
  return (
    <div className={`mt-4 ${rows}`}>
      <Link to="/admin/demo" className={`${smallBtn} min-h-16 w-full justify-between text-left`}>
        <span><span className="block text-lg">Learn how it works</span><span className="block text-sm font-normal text-dim">A short guided demo. Nothing is saved.</span></span>
        <span className="font-display text-xl">Start</span>
      </Link>
    </div>
  )
}
