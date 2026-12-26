import { Link, useParams } from 'react-router'
import { useData } from '../api'
import type { Match, Team } from '../types'
import { Card, Chevron, LiveBadge, MatchRow, matchTitle, Pitch, Section, Shirt, Suspended, Timeline } from '../ui'
import { fmtTime, minutes } from '../util'

export function Matches() {
  const { s } = useData()
  const league = s.matches.filter((m) => m.stage === 'league')
  const rounds = [...new Set(league.map((m) => m.round!))]
  return (
    <>
      <h1 className="text-4xl font-bold">Matches</h1>
      {rounds.map((r) => (
        <Section key={r} title={`Round ${r}`}>
          <div className="divide-y divide-rail">{league.filter((m) => m.round === r).map((m) => <MatchRow key={m.id} m={m} />)}</div>
        </Section>
      ))}
      {s.matches.filter((m) => m.stage !== 'league').map((m) => <Section key={m.id} title={matchTitle(m)}><MatchRow m={m} /></Section>)}
    </>
  )
}

function Squad({ m, team }: { m: Match; team: Team }) {
  return (
    <div className="min-w-0">
      <Link to={`/team/${team.code}`} className="mb-1 flex min-h-12 items-center gap-2 rounded-md border border-rail bg-stand px-2 leading-tight font-semibold active:bg-rail"><Shirt team={team} size={26} /><span className="min-w-0 flex-1">{team.name}</span><Chevron /></Link>
      <ul className="divide-y divide-rail">
        {team.players.map((p) => {
          const out = m.sentOff.includes(p.id) ? 'sent off' : m.suspended.includes(p.id) ? 'suspended' : ''
          return (
            <li key={p.id} className="py-2 leading-tight">
              {p.name}
              {out ? <span className="flex items-center gap-1.5 text-sm text-card-red"><Card color="red" />{out}</span> : p.isCaptain && <span className="block text-sm text-dim">captain</span>}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export function MatchPage() {
  const { s, team } = useData()
  const m = s.matches.find((x) => x.number === Number(useParams().number))
  if (!m) return <p>There is no match with this number.</p>
  const tz = s.tournament.timezone
  const home = team(m.home.teamId), away = team(m.away.teamId)
  const ids = [m.home.teamId, m.away.teamId]
  const others = m.home.teamId && m.away.teamId
    ? s.matches.filter((x) => x.id !== m.id && x.status === 'confirmed' && ids.includes(x.home.teamId) && ids.includes(x.away.teamId)) : []
  const facts: [string, string][] = [
    ['Scheduled', `${fmtTime(m.scheduledStart, tz)} to ${fmtTime(m.scheduledEnd, tz)}`],
    ['Length', m.clock.periods === 1 ? `${m.clock.periodMs / 60000} minutes` : `2 halves of ${m.clock.periodMs / 60000} minutes`],
  ]
  if (m.clock.kickedOffAt) facts.push(['Kicked off', fmtTime(m.clock.kickedOffAt, tz)])
  if (m.clock.extraMs.length) facts.push(['Extra time played', m.clock.extraMs.map(minutes).join(' and ')])
  return (
    <>
      <div className="mb-2 flex items-baseline justify-between"><h1 className="text-2xl">{matchTitle(m)}</h1>{m.status === 'live' && <LiveBadge />}</div>
      <Pitch m={m} />
      <div className="mt-3 space-y-3"><Suspended m={m} /><Timeline m={m} /></div>
      {home && away && <Section title="Squads"><div className="grid grid-cols-2 gap-5"><Squad m={m} team={home} /><Squad m={m} team={away} /></div></Section>}
      <Section title="Match details">
        <dl className="divide-y divide-rail">{facts.map(([k, v]) => <div key={k} className="flex justify-between gap-4 py-2.5"><dt className="text-dim">{k}</dt><dd className="font-semibold">{v}</dd></div>)}</dl>
      </Section>
      {others.length > 0 && <Section title="Other meetings"><div className="divide-y divide-rail">{others.map((x) => <MatchRow key={x.id} m={x} />)}</div></Section>}
    </>
  )
}
