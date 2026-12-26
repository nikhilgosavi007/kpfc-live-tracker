import { AnimatePresence } from 'motion/react'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { upcoming, useData } from '../api'
import type { Match, MatchEvent, Team } from '../types'
import { Card, LiveBadge, matchTitle, Pitch, Shirt, Suspended, Timeline } from '../ui'
import { clockText, elapsedMs, fmtTime, useServerNow } from '../util'
import { EditSheet, EntrySheet } from './Entry'
import { btn, Confirm, field, primary, Sheet, useKit } from './kit'

let audio: AudioContext | undefined
/** iPhones only allow sound after a tap, so every tap on the console primes it. */
const primeAudio = () => {
  audio ??= new AudioContext()
  if (audio.state === 'suspended') void audio.resume()
}
function alarm() {
  navigator.vibrate?.([500, 200, 500, 200, 500])
  if (!audio) return
  for (const i of [0, 1, 2]) {
    const o = audio.createOscillator(), g = audio.createGain(), at = audio.currentTime + i * 0.45
    o.frequency.value = 1050
    g.gain.setValueAtTime(0.5, at)
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.35)
    o.connect(g).connect(audio.destination)
    o.start(at)
    o.stop(at + 0.36)
  }
}

function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | undefined, gone = false
    const get = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const l = await navigator.wakeLock.request('screen')
        if (gone) void l.release()
        else lock = l
      } catch { /* low battery mode refuses */ }
    }
    void get()
    document.addEventListener('visibilitychange', get)
    return () => { gone = true; document.removeEventListener('visibilitychange', get); void lock?.release() }
  }, [on])
}

type Open =
  | { is: 'entry'; kind: 'goal' | 'card'; team: Team; at: number }
  | { is: 'edit'; event: MatchEvent }
  | { is: 'stop' | 'reset' | 'end'; at: number }
  | { is: 'reopen' } | { is: 'time' }

export function Console() {
  const { s } = useData()
  const { number } = useParams()
  const m = s.matches.find((x) => x.number === Number(number))
  if (!m) return <p>There is no match with this number.</p>
  return <MatchConsole key={m.id} m={m} />
}

/** `onConfirmed` replaces moving on to the next match; the demo uses it. */
export function MatchConsole({ m, onConfirmed }: { m: Match; onConfirmed?: () => void }) {
  const { s, team } = useData()
  const { act, busy } = useKit()
  const go = useNavigate()
  const [open, setOpen] = useState<Open>()
  const close = () => setOpen(undefined)
  const live = m.status === 'live'
  const now = useServerNow(s, live)
  const c = m.clock
  const text = clockText(m, now)
  const home = team(m.home.teamId), away = team(m.away.teamId)
  const next = upcoming(s).find((x) => x.id !== m.id)
  const other = s.matches.find((x) => x.status === 'live' && x.id !== m.id)
  useWakeLock(live)

  // Sound the alarm once when a period or the break runs out.
  const over = c.phase === 'break' ? now >= Date.parse(c.breakEndsAt!) : c.phase === 'running' && elapsedMs(c, now) >= c.periodMs
  const wasOver = useRef(over)
  useEffect(() => {
    if (over && !wasOver.current) alarm()
    wasOver.current = over
  }, [over])

  const clock = (action: string, at = Date.now()) => act('POST', `/admin/matches/${m.id}/clock`, { action, agoMs: Date.now() - at })
  const endLabel = c.period < c.periods ? 'End first half' : 'End match'

  const entryButtons = home && away && (
    <div className="mt-4 grid grid-cols-2 gap-3">
      {[home, away].map((t) => (
        <div key={t.id} className="space-y-4">
          <button disabled={busy} data-tour={t === home ? 'goal-home' : 'goal-away'} onClick={() => setOpen({ is: 'entry', kind: 'goal', team: t, at: Date.now() })}
            className="key flex min-h-28 w-full flex-col items-center justify-center gap-1 font-display text-3xl font-bold"
            style={{ '--face': t.code === 'A' ? '#24262d' : t.color, '--edge': `color-mix(in srgb, ${t.code === 'A' ? '#000' : t.color} 62%, #000)`, color: t.code === 'D' ? '#0b1636' : '#fff' } as CSSProperties}>
            Goal<span className="text-lg font-semibold">{t.name}</span>
          </button>
          <button disabled={busy} data-tour={t === home ? 'card-home' : 'card-away'} onClick={() => setOpen({ is: 'entry', kind: 'card', team: t, at: Date.now() })} aria-label={`Card for ${t.name}`} className={`${btn} flex w-full items-center justify-center gap-2`}>
            <Card color="yellow" /><Card color="red" />Card
          </button>
        </div>
      ))}
    </div>
  )

  return (
    <div onPointerDown={primeAudio}>
      <div className="mb-3 flex items-center justify-between">
        <h1 className="text-2xl">{matchTitle(m)}</h1>
        {live ? <LiveBadge /> : <span className="text-sm text-dim">{m.status === 'confirmed' ? 'Confirmed' : m.status === 'ended' ? 'Full time' : 'Not started'}</span>}
      </div>

      {m.status === 'scheduled' && (
        <>
          <Pitch m={m} flash={false} />
          <div className="mt-4 space-y-4">
            <Suspended m={m} />
            {!home || !away ? <p className="text-dim">The teams appear here once the earlier results are confirmed.</p>
              : other ? <p>Match {other.number} is still in progress. <Link to={`/admin/match/${other.number}`} className="font-semibold text-pitch underline">Go to it</Link></p>
              : <button disabled={busy} data-tour="kickoff" onClick={() => void clock('start')} className={`${primary} min-h-24 text-4xl`}>Kick off</button>}
            <button onClick={() => setOpen({ is: 'time' })} className={`${btn} w-full`}>Change kick-off time</button>
          </div>
        </>
      )}

      {live && home && away && (
        <>
          <div data-tour="clock" className="rounded-lg bg-stand p-4 text-center">
            <div role="timer" className={`font-display text-[5.5rem] leading-none font-bold tabular-nums ${c.phase === 'paused' ? 'text-dim' : ''}`}>
              {c.phase === 'break' ? <span className="text-6xl">Half time</span> : text.main}
              {text.extra && <span className="ml-3 align-middle text-4xl text-amber">{text.extra}</span>}
            </div>
            <div className={`mt-1 min-h-6 font-semibold ${over ? 'text-amber' : 'text-dim'}`}>
              {c.phase === 'break' ? (over ? 'The break is over' : text.note) : over ? 'Time is up. End it on the referee\'s whistle.' : text.note}
            </div>
            <div data-tour="clock-buttons" className="mt-3 flex gap-3">
              {c.phase === 'running' && <button disabled={busy} data-tour="stop" onClick={() => setOpen({ is: 'stop', at: Date.now() })} className={`${btn} flex-1`}>Pause</button>}
              {c.phase === 'paused' && <button disabled={busy} data-tour="resume" onClick={() => void clock('start')} className={`${primary} min-h-14 flex-1`}>Resume</button>}
              {c.phase !== 'break' && <button disabled={busy} onClick={() => setOpen({ is: 'reset', at: Date.now() })} className={`${btn} flex-1`}>Reset</button>}
              {c.phase === 'break' && <button disabled={busy} onClick={() => void clock('start')} className={primary}>Start second half</button>}
            </div>
          </div>
          <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            <div className="flex items-center gap-2 text-sm leading-tight font-semibold"><Shirt team={home} size={30} /><span>{home.name}<span className="block font-normal text-dim">{m.homeEnd} end</span></span></div>
            <div className="font-display text-6xl leading-none font-bold tabular-nums">{m.homeScore}<span className="mx-1 text-dim">:</span>{m.awayScore}</div>
            <div className="flex flex-row-reverse items-center gap-2 text-right text-sm leading-tight font-semibold"><Shirt team={away} size={30} /><span>{away.name}<span className="block font-normal text-dim">{m.awayEnd} end</span></span></div>
          </div>
          {entryButtons}
          <div className="mt-5"><Timeline m={m} onEdit={(event) => setOpen({ is: 'edit', event })} /></div>
          {c.phase !== 'break' && <button disabled={busy} data-tour="end" onClick={() => setOpen({ is: 'end', at: Date.now() })} className={`mt-6 w-full ${over ? primary : btn}`}>{endLabel}</button>}
        </>
      )}

      {m.status === 'ended' && (
        <>
          <Pitch m={m} flash={false} />
          <p className="mt-4 text-dim">Check the score and the scorers. The table and knockout update when you confirm.</p>
          <div className="mt-3"><Timeline m={m} onEdit={(event) => setOpen({ is: 'edit', event })} /></div>
          {m.needsShootout ? <Shootout m={m} /> : (
            <button disabled={busy} onClick={async () => { if (await act('POST', `/admin/matches/${m.id}/confirm`, {})) (onConfirmed ?? (() => go(next ? `/admin/match/${next.number}` : '/admin')))() }} data-tour="confirm" className={`${primary} mt-5`}>
              Confirm result {m.homeScore}:{m.awayScore}
            </button>
          )}
          <h2 className="mt-8 text-xl">Missed something?</h2>
          {entryButtons}
        </>
      )}

      {m.status === 'confirmed' && (
        <>
          <Pitch m={m} flash={false} />
          <div className="mt-3"><Timeline m={m} /></div>
          {next && <Link to={`/admin/match/${next.number}`} className={`${primary} mt-6 grid place-items-center`}>Go to match {next.number}</Link>}
          <button onClick={() => setOpen({ is: 'reopen' })} className={`${btn} mt-3 w-full`}>Reopen to correct it</button>
        </>
      )}

      <AnimatePresence>
        {open?.is === 'entry' && <EntrySheet key="entry" m={m} team={open.team} kind={open.kind} tappedAt={open.at} onClose={close} />}
        {open?.is === 'edit' && <EditSheet key="edit" m={m} event={open.event} onClose={close} />}
        {open?.is === 'stop' && <Confirm key="stop" title="Pause the clock?" text="Best to let it run: time lost can be added as extra time at the end. Pause only for a long break, then tap Resume." yes="Pause clock" onYes={() => void clock('stop', open.at)} onClose={close} />}
        {open?.is === 'reset' && <Confirm key="reset" danger title="Reset the clock to zero?" text={`The time played in this ${c.periods > 1 ? 'half' : 'match'} is lost. Goals and cards stay.`} yes="Reset clock" onYes={() => void clock('reset', open.at)} onClose={close} />}
        {open?.is === 'end' && <Confirm key="end" title={`${endLabel}?`} text={over ? 'The extra time played is saved.' : 'Time is not up yet. You can\'t restart the clock after this.'} danger={!over} yes={endLabel} onYes={() => void clock('end_period', open.at)} onClose={close} />}
        {open?.is === 'reopen' && <Reopen key="reopen" m={m} onClose={close} />}
        {open?.is === 'time' && <ChangeTime key="time" m={m} onClose={close} />}
      </AnimatePresence>
    </div>
  )
}

function Shootout({ m }: { m: Match }) {
  const { team } = useData()
  const { act, busy } = useKit()
  const [v, setV] = useState({ home: 0, away: 0 })
  const step = (k: 'home' | 'away') => (
    <div className="flex-1 text-center">
      <div className="mb-2 font-semibold">{team(m[k].teamId)?.name}</div>
      <div className="flex items-center justify-center gap-1">
        <button aria-label="One less" onClick={() => setV({ ...v, [k]: Math.max(0, v[k] - 1) })} className={`${btn} w-13 px-0!`}>−</button>
        <span className="w-8 font-display text-5xl font-bold tabular-nums">{v[k]}</span>
        <button aria-label="One more" onClick={() => setV({ ...v, [k]: v[k] + 1 })} className={`${btn} w-13 px-0!`}>+</button>
      </div>
    </div>
  )
  return (
    <div className="mt-5 rounded-lg bg-stand p-4">
      <h2 className="text-2xl">Penalty shootout</h2>
      <p className="mb-4 text-dim">The match is level. Enter the penalties each team scored.</p>
      <div className="flex gap-2">{step('home')}{step('away')}</div>
      <button disabled={busy || v.home === v.away} onClick={() => void act('POST', `/admin/matches/${m.id}/shootout`, v)} className={`${primary} mt-5`}>Save shootout</button>
    </div>
  )
}

function Reopen({ m, onClose }: { m: Match; onClose: () => void }) {
  const { s } = useData()
  const { act, busy } = useKit()
  const [reason, setReason] = useState('')
  const started = s.matches.some((x) => x.number > m.number && x.stage !== 'league' && x.status !== 'scheduled')
  return (
    <Sheet title="Reopen this match?" onClose={onClose}>
      <form onSubmit={async (e) => { e.preventDefault(); if (await act('POST', `/admin/matches/${m.id}/reopen`, { reason })) onClose() }}>
        {started && <p className="mb-3 font-semibold text-amber">A later knockout match has already kicked off. If this correction changes who qualified, the teams in that match stay as they are.</p>}
        <label className="block"><span className="mb-1 block text-dim">What needs correcting?</span><input required maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Wrong scorer" className={field} /></label>
        <button disabled={busy} className={`${primary} mt-5`}>Reopen match</button>
      </form>
    </Sheet>
  )
}

function ChangeTime({ m, onClose }: { m: Match; onClose: () => void }) {
  const { s } = useData()
  const { act, busy } = useKit()
  const tz = s.tournament.timezone
  const [t, setT] = useState(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: tz }).format(new Date(m.scheduledStart)))
  const save = async () => {
    // India has no daylight saving, so the offset is fixed.
    if (await act('PATCH', `/admin/matches/${m.id}`, { scheduledStart: `${s.tournament.date}T${t}:00+05:30` })) onClose()
  }
  return (
    <Sheet title="Change kick-off time" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); void save() }}>
        <label className="block"><span className="mb-1 block text-dim">Now {fmtTime(m.scheduledStart, tz)}. Other matches keep their times.</span><input type="time" required value={t} onChange={(e) => setT(e.target.value)} className={field} /></label>
        <button disabled={busy} className={`${primary} mt-5`}>Save time</button>
      </form>
    </Sheet>
  )
}
