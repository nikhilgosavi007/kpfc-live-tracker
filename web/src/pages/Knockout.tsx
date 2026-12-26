import { Link } from 'react-router'
import { useBase, useData } from '../api'
import { Chevron, LiveBadge, Shirt, Side } from '../ui'
import type { Match, Stage } from '../types'
import { fmtTime, stageName } from '../util'

export function Knockout() {
  const { s, team } = useData()
  const base = useBase()
  const get = (st: Stage) => s.matches.find((m) => m.stage === st)!

  const tie = (m: Match) => (
    <Link data-tour={m.stage} to={`${base}/match/${m.number}`} className={`key key-row block p-4 ${m.stage === 'final' ? 'outline-2 outline-offset-0 outline-pitch' : ''}`}>
      <div className="mb-2 flex items-center gap-2">
        <h2 className="flex-1 text-2xl">{stageName(m)}</h2>
        {m.status === 'live' ? <LiveBadge /> : <span className="text-sm text-dim">{m.status === 'scheduled' ? fmtTime(m.scheduledStart, s.tournament.timezone) : 'Full time'}</span>}
        <Chevron />
      </div>
      {[{ slot: m.home, n: m.homeScore, p: m.shootout?.home }, { slot: m.away, n: m.awayScore, p: m.shootout?.away }].map(({ slot, n, p }, i) => (
        <div key={i} className={`flex items-center gap-3 py-1.5 ${m.winnerId && m.winnerId !== slot.teamId ? 'text-dim' : ''}`}>
          <Shirt team={team(slot.teamId)} size={28} />
          <span className="flex-1 leading-tight font-semibold"><Side slot={slot} captain /></span>
          {m.status !== 'scheduled' && <span className="font-display text-3xl leading-none font-bold tabular-nums">{n}{p !== undefined && <span className="ml-1 text-lg">({p})</span>}</span>}
        </div>
      ))}
    </Link>
  )
  const link = (text: string) => (
    <div className="flex items-center gap-3 pt-2.5 pb-1.5 pl-6 text-sm text-dim"><span className="h-9 w-0.5 bg-rail" />{text}</div>
  )
  return (
    <>
      <h1 className="text-4xl font-bold">Knockout</h1>
      <p className="mt-1 mb-5 text-dim">First and second in the table get two chances to reach the final. Third has to win both matches.</p>
      {tie(get('sf1'))}
      {link('The winner goes straight to the final. The runner-up plays again.')}
      {tie(get('sf2'))}
      {link('The winner takes the last place in the final.')}
      {tie(get('final'))}
    </>
  )
}
