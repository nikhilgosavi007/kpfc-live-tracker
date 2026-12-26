import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useBase, useData } from './api'
import type { Match, MatchEvent, Slot, Team } from './types'
import { cardReasons, clockText, fmtTime, goalTypes, slotName, stageName, useServerNow } from './util'

export function Shirt({ team, size = 24 }: { team?: Team; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="shrink-0">
      <path
        d="M11 3 3 7.5 5.5 14 9 12.8V29h14V12.8l3.500 1.200L29 7.500 21 3c-1 2.300-2.800 3.500-5 3.500S12 5.300 11 3Z"
        fill={team?.color ?? 'transparent'} strokeDasharray={team ? undefined : '3 2.500'}
        stroke="currentColor" strokeOpacity={0.6} strokeWidth={1.600} strokeLinejoin="round"
      />
    </svg>
  )
}

export function TeamName({ team, captain = true }: { team: Team; captain?: boolean }) {
  return <>{team.name}{captain && team.captain && <>{' '}<span className="inline-block font-normal opacity-75">(Capt. {team.captain})</span></>}</>
}

/** A team, or what will decide it. */
export function Side({ slot, captain }: { slot: Slot; captain?: boolean }) {
  const { team } = useData()
  const t = team(slot.teamId)
  if (t) return <TeamName team={t} captain={captain} />
  const hint = team(slot.hintId)
  return <>{slotName(slot.label)}{hint && <span className="block text-sm font-normal opacity-75">currently {hint.name}</span>}</>
}

/** Marks a row that opens another page. */
export function Chevron({ back }: { back?: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={`shrink-0 opacity-70 ${back ? '-ml-1.5 rotate-180' : '-mr-1'}`}>
      <path d="m7.5 4 6 6-6 6" />
    </svg>
  )
}

/** A row that opens another page, as a raised card. */
export const tapRow = 'key key-row px-3.5'
/** Small button for secondary links. */
export const smallBtn = 'key inline-flex min-h-11 items-center gap-1 px-3.5 font-semibold'
/** Stack of raised rows. */
export const rows = 'space-y-3.5'

export function LiveBadge({ children = 'Live' }: { children?: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-pitch">
      <span className="pulse size-2 rounded-full bg-current" />{children}
    </span>
  )
}

export function Card({ color }: { color: 'yellow' | 'red' }) {
  return <span role="img" aria-label={`${color} card`} className="inline-block h-4 w-3 shrink-0 rounded-[2px]" style={{ background: color === 'red' ? '#f0353c' : '#ffd23b' }} />
}

export function Ball() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" role="img" aria-label="Goal" className="shrink-0">
      <circle cx="8" cy="8" r="7" fill="#fff" stroke="#0b1636" /><path d="m8 4.800 3 2.200-1.100 3.500H6.100L5 7Z" fill="#0b1636" />
    </svg>
  )
}

function Score({ value }: { value: number }) {
  return (
    <span className="relative inline-block overflow-hidden tabular-nums">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={value} className="inline-block" initial={{ y: '-90%' }} animate={{ y: 0 }} exit={{ y: '90%' }} transition={{ type: 'spring', stiffness: 260, damping: 26 }}>
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  )
}

/** The match drawn on the pitch: each team stands at its real end. */
export function Pitch({ m, flash = true }: { m: Match; flash?: boolean }) {
  const { s, team, player } = useData()
  const ticking = m.status === 'live'
  const now = useServerNow(s, ticking)
  const clock = clockText(m, now)
  const started = m.status !== 'scheduled'

  const total = m.homeScore + m.awayScore
  const seen = useRef({ id: m.id, total })
  const [goal, setGoal] = useState<MatchEvent>()
  useEffect(() => {
    const was = seen.current
    seen.current = { id: m.id, total }
    if (!flash || was.id !== m.id || total <= was.total) return
    setGoal(m.events.filter((e) => e.kind === 'goal').at(-1))
    const t = setTimeout(() => setGoal(undefined), 3500)
    return () => clearTimeout(t)
    // Only a change of score should trigger this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m.id, total])

  const side = (slot: Slot, end: string) => (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
      <span className="text-sm opacity-90">{end} end</span>
      <Shirt team={team(slot.teamId)} size={52} />
      <span className="font-display text-xl leading-tight font-semibold"><Side slot={slot} captain={false} /></span>
      {team(slot.teamId)?.captain && <span className="font-display text-[0.95rem] leading-tight font-semibold whitespace-nowrap opacity-85">Capt. {team(slot.teamId)!.captain}</span>}
    </div>
  )

  return (
    <div data-tour="pitch" className="turf relative overflow-hidden rounded-lg px-3 pt-4 pb-5">
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 400 220" preserveAspectRatio="xMidYMid slice" fill="none" stroke="#fff" strokeOpacity=".32" strokeWidth="2" aria-hidden>
        <path d="M200 0v220M-20 55H34v110h-54M420 55h-54v110h54" /><circle cx="200" cy="110" r="66" />
      </svg>
      <div className="relative flex items-start gap-1">
        {side(m.home, m.homeEnd)}
        <div className="flex w-28 shrink-0 flex-col items-center pt-1 min-[360px]:w-32">
          {started ? (
            <>
              <div className="font-display text-[4.25rem] leading-none font-bold" aria-label={`${m.homeScore} to ${m.awayScore}`}>
                <Score value={m.homeScore} /><span className="mx-1.5 opacity-70">:</span><Score value={m.awayScore} />
              </div>
              {m.shootout && <div className="text-sm">{m.shootout.home}:{m.shootout.away} on penalties</div>}
              <div className="mt-2 rounded-md bg-[#052313] px-2.5 py-1 font-display text-xl leading-none font-semibold tabular-nums" role="timer">
                {clock.main}{clock.extra && <span className="ml-1.5 text-[#ffb938]">{clock.extra}</span>}
              </div>
              {clock.note && <div className="mt-1 text-sm">{clock.note}</div>}
            </>
          ) : (
            <>
              <div className="pt-5 font-display text-3xl leading-none font-bold whitespace-nowrap min-[360px]:text-4xl">{fmtTime(m.scheduledStart, s.tournament.timezone)}</div>
              <div className="mt-1 text-sm">scheduled</div>
            </>
          )}
        </div>
        {side(m.away, m.awayEnd)}
      </div>
      <AnimatePresence>
        {goal && (
          <motion.div aria-live="polite" className="absolute inset-0 flex flex-col items-center justify-center bg-[#ffd23b] text-center text-[#0b1636]"
            initial={{ clipPath: 'circle(0% at 50% 50%)' }} animate={{ clipPath: 'circle(100% at 50% 50%)' }} exit={{ opacity: 0 }} transition={{ duration: 0.45 }}>
            <span className="font-display text-6xl leading-none font-bold">Goal!</span>
            <span className="mt-1 text-lg font-semibold">
              {goal.goalType === 'own_goal' ? 'Own goal' : player(goal.playerId)?.name ?? ''} for {team(goal.teamId)?.name}
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export function Timeline({ m, onEdit }: { m: Match; onEdit?: (e: MatchEvent) => void }) {
  const { player } = useData()
  if (!m.events.length) return <p className="text-dim">{m.status === 'scheduled' ? 'Goals and cards appear here once the match starts.' : 'No goals or cards.'}</p>
  const yellows: Record<number, number> = {}
  const second = new Set<string>()
  for (const e of m.events) {
    if (e.cardColor === 'yellow' && e.playerId && (yellows[e.playerId] = (yellows[e.playerId] ?? 0) + 1) === 2) second.add(e.id)
  }
  return (
    <ol className="divide-y divide-rail">
      {[...m.events].reverse().map((e) => {
        const right = e.teamId === m.away.teamId
        const detail = [
          e.assistId && `assist ${player(e.assistId)?.name}`,
          e.goalType && e.goalType !== 'open_play' && goalTypes[e.goalType].toLowerCase(),
          e.cardReason && cardReasons[e.cardReason].toLowerCase(),
          second.has(e.id) && 'second yellow, sent off',
        ].filter(Boolean).join(', ')
        return (
          <li key={e.id} className={`flex items-center gap-3 py-2.5 ${right ? 'flex-row-reverse text-right' : ''}`}>
            <span className="w-12 shrink-0 font-display text-lg font-semibold tabular-nums">{e.minute}</span>
            {e.kind === 'goal' ? <Ball /> : <><Card color={e.cardColor!} />{second.has(e.id) && <Card color="red" />}</>}
            <span className="min-w-0 flex-1">
              <span className="font-semibold">{player(e.playerId)?.name ?? 'Unknown player'}</span>
              {detail && <span className="block text-sm text-dim">{detail}</span>}
            </span>
            {onEdit && <button data-tour="edit" onClick={() => onEdit(e)} className="key min-h-11 px-3.5 text-sm font-semibold">Edit</button>}
          </li>
        )
      })}
    </ol>
  )
}

export function MatchRow({ m }: { m: Match }) {
  const base = useBase()
  const { s, team } = useData()
  const started = m.status !== 'scheduled'
  const line = (slot: Slot, score: number) => (
    <div className={`flex items-center gap-2.5 ${m.status === 'confirmed' && m.winnerId && m.winnerId !== slot.teamId ? 'text-dim' : ''}`}>
      <Shirt team={team(slot.teamId)} size={22} />
      <span className="min-w-0 flex-1 font-semibold"><Side slot={slot} /></span>
      {started && <span className="font-display text-2xl leading-7 font-bold tabular-nums">{score}</span>}
    </div>
  )
  return (
    <Link to={`${base}/match/${m.number}`} className={`${tapRow} flex items-center gap-3 py-3`}>
      <div className="w-16 shrink-0 text-sm text-dim">
        <div className="font-semibold text-chalk">{m.status === 'live' ? <LiveBadge /> : started ? 'Full time' : fmtTime(m.scheduledStart, s.tournament.timezone)}</div>
        Match {m.number}
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        {line(m.home, m.homeScore)}{line(m.away, m.awayScore)}
        {m.shootout && <div className="text-sm text-dim">{team(m.winnerId)?.name ?? 'Decided'} {m.winnerId ? 'won ' : ''}{Math.max(m.shootout.home, m.shootout.away)}:{Math.min(m.shootout.home, m.shootout.away)} on penalties</div>}
      </div>
      <Chevron />
    </Link>
  )
}

export function Suspended({ m }: { m: Match }) {
  const { player, s } = useData()
  if (!m.suspended.length) return null
  return (
    <p className="flex items-start gap-2 text-sm">
      <span className="mt-0.5"><Card color="red" /></span>
      <span>Suspended: {m.suspended.map((id) => `${player(id)?.name} (${s.teams.find((t) => t.players.some((p) => p.id === id))?.name})`).join(', ')}</span>
    </p>
  )
}

export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-7">
      <div className="mb-2 flex items-baseline justify-between gap-3"><h2 className="text-2xl">{title}</h2>{aside}</div>
      {children}
    </section>
  )
}

export const matchTitle = (m: Match) => (m.stage === 'league' ? `Match ${m.number}, ${stageName(m).toLowerCase()}` : stageName(m))
