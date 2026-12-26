import { Link } from 'react-router'
import { currentMatch, upcoming, useData } from '../api'
import { Chevron, LiveBadge, MatchRow, matchTitle, Pitch, rows, Section, Shirt, Suspended, tapRow, Timeline } from '../ui'
import { fmtTime } from '../util'

export function Live() {
  const { s, team } = useData()
  const now = currentMatch(s)
  const next = upcoming(s)
  const done = s.matches.filter((m) => m.status === 'confirmed')
  const final = s.matches.find((m) => m.stage === 'final')
  const champion = team(final?.winnerId)
  const hero = now ?? next[0]
  const later = now ? next : next.slice(1)

  return (
    <>
      {champion && final ? (
        <>
          <div className="mb-4 flex items-center gap-4">
            <Shirt team={champion} size={72} />
            <h1 className="text-4xl leading-none font-bold">{champion.name} are the champions</h1>
          </div>
          <Pitch m={final} flash={false} />
        </>
      ) : hero && (
        <>
          <div className="mb-2 flex items-baseline justify-between">
            <h1 className="text-2xl">{matchTitle(hero)}</h1>
            {hero.status === 'live' ? <LiveBadge /> : <span className="text-sm text-dim">{hero.status === 'ended' ? 'Awaiting confirmation' : done.length ? 'Up next' : 'First match'}</span>}
          </div>
          <Pitch m={hero} />
          <div className="mt-3 space-y-3">
            <Suspended m={hero} />
            {now && <Timeline m={hero} />}
            {!now && !done.length && (
              <p className="text-dim">
                {new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(s.tournament.date))} at {s.tournament.venue}. Teams report at 7:00 am.
              </p>
            )}
          </div>
        </>
      )}

      {later.length > 0 && (
        <Section title="Next up" aside={<span className="text-sm text-dim">scheduled times</span>}>
          <div data-tour="next-up" className={rows}>
            {later.slice(0, 2).map((m) => <div key={m.id}><MatchRow m={m} />{m.suspended.length > 0 && <div className="mt-2.5 pl-3.5"><Suspended m={m} /></div>}</div>)}
          </div>
        </Section>
      )}
      {done.length > 0 && !champion && (
        <Section title="Last result"><MatchRow m={done.at(-1)!} /></Section>
      )}
      {s.standings.some((r) => r.played > 0) && !champion && (
        <Section title="Table">
          <Link to="/table" className={`${tapRow} block pt-2 pb-3`}>
          <ol>
            {s.standings.map((r) => (
              <li key={r.teamId} className={r.position === 4 ? 'border-t-2 border-dashed border-rail text-dim' : ''}><div className="flex min-h-10 items-center gap-3">
                <span className="w-4 font-display text-xl font-bold">{r.position}</span><Shirt team={team(r.teamId)} size={22} />
                <span className="flex-1 font-semibold">{team(r.teamId)?.name}</span>
                <span className="font-display text-xl font-bold tabular-nums">{r.points} <span className="text-base font-semibold text-dim">pts</span></span>
              </div></li>
            ))}
          </ol>
          <span className="mt-1 flex items-center justify-center gap-1 font-semibold">See the full table<Chevron /></span>
          </Link>
        </Section>
      )}
      {!now && done.length === 0 && next[0] && <p className="mt-6 text-sm text-dim">Final at {fmtTime(final!.scheduledStart, s.tournament.timezone)}.</p>}
    </>
  )
}
