import { Link, NavLink, useMatch } from 'react-router'
import { currentMatch, upcoming, useData } from '../api'
import { Chevron, Shirt } from '../ui'
import { clockText, useServerNow } from '../util'
import { useTimeUp } from './timekeeper'

/** The organiser's bottom bar. "Match" always leads back to the match being played. */
export function OrganiserBar() {
  const { s } = useData()
  const m = currentMatch(s) ?? upcoming(s)[0]
  const onMatch = !!useMatch('/admin/match/:number')
  const tabs: [string, string, boolean?][] = [
    [m ? `/admin/match/${m.number}` : '/admin', 'Match', onMatch], ['/admin', 'Matches'], ['/admin/table', 'Table'], ['/admin/knockout', 'Knockout'], ['/admin/stats', 'Stats'], ['/admin/tools', 'Tools'],
  ]
  return (
    <nav aria-label="Organiser" className="fixed inset-x-0 bottom-0 z-20 border-t border-rail bg-stand pb-[env(safe-area-inset-bottom)]">
      <div data-tour="bar" className="mx-auto flex max-w-lg">
        {tabs.map(([to, label, on]) => (
          <NavLink key={label} to={to} end className={({ isActive }) => `flex-auto border-t-[3px] px-1 py-3 text-center font-display text-lg font-semibold ${(on ?? (isActive && label !== 'Match')) ? 'border-pitch text-chalk' : 'border-transparent text-dim'}`}>{label}</NavLink>
        ))}
      </div>
    </nav>
  )
}

/** Score and clock of the running match, on every organiser page except the match itself. */
export function LiveStrip() {
  const { s, team } = useData()
  const m = currentMatch(s)
  const now = useServerNow(s, m?.status === 'live')
  const over = useTimeUp(m, now)
  if (!m) return null
  const text = clockText(m, now)
  return (
    <Link to={`/admin/match/${m.number}`} className={`key sticky top-[calc(var(--bar,0px)+0.5rem)] z-10 mb-5 flex min-h-14 items-center gap-2.5 px-3.5 ${over || m.status === 'ended' ? 'key-alert' : ''}`}>
      <Shirt team={team(m.home.teamId)} /><span className="font-display text-2xl font-bold tabular-nums">{m.homeScore}:{m.awayScore}</span><Shirt team={team(m.away.teamId)} />
      <span className="flex-1 text-center font-display text-xl font-semibold tabular-nums">{m.status === 'ended' ? (m.needsShootout ? 'Enter shootout' : 'Save correction') : <>{text.main}{text.extra && ` ${text.extra}`}</>}</span>
      <span className="text-sm font-semibold">{over ? 'Time is up' : 'Back to match'}</span><Chevron />
    </Link>
  )
}
