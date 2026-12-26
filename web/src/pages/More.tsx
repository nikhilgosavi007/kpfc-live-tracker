import { useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import { setCookieChoice, useCookieChoice } from '../analytics'
import { useData } from '../api'
import { startVisitorTour } from '../tour/VisitorTour'
import type { PlayerStat } from '../types'
import { Card, Chevron, MatchRow, rows, Section, Shirt, smallBtn, tapRow, TeamName } from '../ui'

export function More() {
  const cookies = useCookieChoice() === 'yes'
  const [light, setLight] = useState(document.documentElement.dataset.theme === 'light')
  const toggle = () => {
    const next = !light
    setLight(next)
    if (next) document.documentElement.dataset.theme = 'light'
    else delete document.documentElement.dataset.theme
    try { localStorage.theme = next ? 'light' : 'dark' } catch { /* private mode */ }
  }
  const row = `${tapRow} flex min-h-16 w-full items-center justify-between gap-4 py-3 text-left`
  return (
    <>
      <h1 className="text-4xl font-bold">More</h1>
      <div className={`mt-4 ${rows}`}>
        {[['/stats', 'Stats', 'Top scorers, assists, cards and awards'], ['/rules', 'Rules', 'How the tournament works']].map(([to, a, b]) => (
          <Link key={to} to={to} className={row}><span><span className="block font-display text-2xl font-semibold">{a}</span><span className="text-dim">{b}</span></span><Chevron /></Link>
        ))}
        <button onClick={startVisitorTour} className={row}><span><span className="block font-display text-2xl font-semibold">Take the tour</span><span className="text-dim">A quick look around this site</span></span><Chevron /></button>
        <button data-tour="light" onClick={toggle} role="switch" aria-checked={light} className={row}>
          <span><span className="block font-display text-2xl font-semibold">Light mode</span><span className="text-dim">Easier to read in bright sun</span></span>
          <span className={`flex h-8 w-14 shrink-0 rounded-full p-1 ${light ? 'justify-end bg-pitch' : 'bg-rail'}`}><span className="size-6 rounded-full bg-white" /></span>
        </button>
        <button onClick={() => setCookieChoice(cookies ? 'no' : 'yes')} role="switch" aria-checked={cookies} className={row}>
          <span><span className="block font-display text-2xl font-semibold">Visitor cookies</span><span className="text-dim">Lets us count you once, not on every visit</span></span>
          <span className={`flex h-8 w-14 shrink-0 rounded-full p-1 ${cookies ? 'justify-end bg-pitch' : 'bg-rail'}`}><span className="size-6 rounded-full bg-white" /></span>
        </button>
      </div>
      <Link to="/admin" reloadDocument className={`${smallBtn} mt-10`}>Organiser login<Chevron /></Link>
      <p className="mt-6 text-sm text-dim">This site uses Microsoft Clarity to see how many people visit and how they use the pages. It uses cookies only if you allow them. <a className="underline underline-offset-4" href="https://privacy.microsoft.com/privacystatement" target="_blank" rel="noreferrer">Microsoft privacy statement</a></p>
    </>
  )
}

function Ranking({ title, rows: list, value, empty }: { title: string; rows: PlayerStat[]; value: (p: PlayerStat) => ReactNode; empty: string }) {
  const { team, player } = useData()
  return (
    <Section title={title}>
      {list.length === 0 ? <p className="text-dim">{empty}</p> : (
        <ol className="divide-y divide-rail">
          {list.slice(0, 10).map((p) => (
            <li key={p.playerId} className="flex items-center gap-3 py-2.5">
              <Shirt team={team(p.teamId)} size={26} />
              <span className="flex-1 leading-tight"><span className="font-semibold">{player(p.playerId)?.name}</span><span className="block text-sm text-dim">{team(p.teamId)?.name}</span></span>
              <span className="flex items-center gap-1.5 font-display text-2xl font-bold tabular-nums">{value(p)}</span>
            </li>
          ))}
        </ol>
      )}
    </Section>
  )
}

export function Stats() {
  const { s, team, player } = useData()
  const p = s.playerStats
  const scorers = p.filter((x) => x.goals > 0)
  const played = s.teamStats.filter((t) => t.played > 0)
  const best = <T,>(list: T[], f: (x: T) => number) => { const m = Math.min(...list.map(f)); return list.filter((x) => f(x) === m) }
  const names = (ids: number[]) => ids.map((id) => team(id)?.name).join(', ')
  const done = s.matches.every((m) => m.status === 'confirmed')
  const awards: [string, string, string][] = []
  if (scorers.length) awards.push(['Golden Boot', best(scorers, (x) => -x.goals).map((x) => player(x.playerId)?.name).join(', '), `${scorers[0].goals} ${scorers[0].goals === 1 ? 'goal' : 'goals'}`])
  if (played.length) {
    const d = best(played, (t) => t.ga / t.played), f = best(played, (t) => t.fairPlay / t.played)
    awards.push(['Best defence', names(d.map((t) => t.teamId)), `${(d[0].ga / d[0].played).toFixed(1)} conceded per match`])
    awards.push(['Fair play', names(f.map((t) => t.teamId)), 'fewest cards per match'])
  }
  return (
    <>
      <h1 className="text-4xl font-bold">Stats</h1>
      {awards.length > 0 && (
        <Section title="Awards" aside={!done && <span className="text-sm text-dim">if it ended now</span>}>
          <dl className="divide-y divide-rail">{awards.map(([a, b, c]) => <div key={a} className="flex justify-between gap-4 py-2.5"><dt className="text-dim">{a}</dt><dd className="text-right font-semibold">{b}<span className="block text-sm font-normal text-dim">{c}</span></dd></div>)}</dl>
        </Section>
      )}
      <Ranking title="Top scorers" rows={scorers} value={(x) => x.goals} empty="Nobody has scored yet." />
      <Ranking title="Assists" rows={p.filter((x) => x.assists > 0).sort((a, b) => b.assists - a.assists)} value={(x) => x.assists} empty="No assists recorded yet." />
      <Ranking title="Cards" rows={p.filter((x) => x.yellow + x.red > 0).sort((a, b) => b.red * 3 + b.yellow - a.red * 3 - a.yellow)}
        value={(x) => <>{x.yellow > 0 && <>{x.yellow}<Card color="yellow" /></>}{x.red > 0 && <>{x.red}<Card color="red" /></>}</>} empty="No cards so far." />
      <Section title="Clean sheets">
        <ol className="divide-y divide-rail">
          {[...s.teamStats].sort((a, b) => b.cleanSheets - a.cleanSheets).map((t) => (
            <li key={t.teamId} className="flex items-center gap-3 py-2.5"><Shirt team={team(t.teamId)} size={26} /><span className="flex-1 font-semibold">{team(t.teamId)?.name}</span><span className="font-display text-2xl font-bold">{t.cleanSheets}</span></li>
          ))}
        </ol>
      </Section>
    </>
  )
}

export function Teams() {
  const { s } = useData()
  return (
    <>
      <h1 className="text-4xl font-bold">Teams</h1>
      <div className={`mt-4 ${rows}`}>
        {s.teams.map((t) => (
          <Link key={t.id} data-tour="team" to={`/team/${t.code}`} className={`${tapRow} flex items-center gap-4 py-4`}>
            <Shirt team={t} size={48} /><span className="flex-1"><span className="block font-display text-2xl font-semibold"><TeamName team={t} /></span><span className="text-dim">{t.jersey} jersey, {t.players.length} players</span></span><Chevron />
          </Link>
        ))}
      </div>
    </>
  )
}

export function TeamPage() {
  const { s } = useData()
  const t = s.teams.find((x) => x.code === useParamsCode())
  if (!t) return <p>There is no such team.</p>
  const stat = (id: number) => s.playerStats.find((x) => x.playerId === id)!
  return (
    <>
      <div className="flex items-center gap-4"><Shirt team={t} size={72} /><h1 className="text-4xl leading-tight font-bold"><TeamName team={t} /></h1></div>
      <table className="mt-6 w-full">
        <thead className="text-sm text-dim"><tr><th className="pb-2 text-left font-normal">Player</th><th className="pb-2 pl-2.5 text-right font-normal">Goals</th><th className="pb-2 pl-2.5 text-right font-normal">Assists</th><th className="pb-2 pl-2.5 text-right font-normal">Cards</th></tr></thead>
        <tbody>
          {t.players.map((p) => {
            const x = stat(p.id)
            return (
              <tr key={p.id} className="border-t border-rail">
                <th scope="row" className="py-2.5 text-left font-semibold">{p.name}{p.isCaptain && <span className="font-normal text-dim"> captain</span>}</th>
                <td className="text-right font-display text-xl font-bold">{x.goals}</td><td className="text-right font-display text-xl font-bold">{x.assists}</td>
                <td><span className="flex justify-end gap-1">{x.yellow + x.red === 0 ? <span className="text-dim">0</span> : <>{Array.from({ length: x.yellow }, (_, i) => <Card key={i} color="yellow" />)}{Array.from({ length: x.red }, (_, i) => <Card key={'r' + i} color="red" />)}</>}</span></td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <Section title="Matches"><div className={rows}>{s.matches.filter((m) => m.home.teamId === t.id || m.away.teamId === t.id).map((m) => <MatchRow key={m.id} m={m} />)}</div></Section>
    </>
  )
}
const useParamsCode = () => useParams().code

// From "Tournament Rules.pdf", with rule 10 following the schedule's top-3 format.
const rules: [string, string[]][] = [
  ['Conduct and safety', ['No foul language, abuse or arguing with the referee. The referee\'s decision is final.', 'Play safe: no pushing, tripping, kicking opponents or dangerous tackles.', 'Wear proper shoes, shorts and your team\'s colour jersey. Remove jewellery and watches. Shin guards are recommended.', 'Teams must report 10 minutes before their match.']],
  ['Cards', ['Yellow card: a warning for rough play, unsporting behaviour or dissent.', 'Two yellow cards equal a red card. The player is out of the ongoing match and misses the next match.', 'Red card: for serious foul play, violence or abusive language. The player is out of the ongoing match and misses the next match. The team plays one player short.']],
  ['Match timing', ['League matches are 10 minutes with no half-time. Semi-finals are 14 minutes (two halves of 7) with a 1 minute break. The final is 20 minutes (two halves of 10) with a 2 minute break. Be punctual: a team that is late plays one player short for that entire match.']],
  ['Points and results', ['Win: 3 points. Draw: 1 point. Loss: 0 points.', 'The top 3 teams qualify for the knockout. 1st plays 2nd in semi-final 1, and the winner goes to the final. The runner-up plays 3rd in semi-final 2 for the other place.', 'Teams level on points are ranked by goal difference, then goals scored, then head-to-head result, then a penalty shootout (sudden death).', 'A drawn knockout match is decided by penalties (3 each, then sudden death).']],
  ['Health and cleanliness', ['Stay hydrated, especially between matches.', 'Bring your own water bottle and Glucon-D.', 'Keep the ground clean after every match.', 'Take your belongings and waste home with you.']],
  ['Playing rules', ['When the ball goes out over the sideline, play restarts with a kick-in instead of a throw-in.', 'A goal can be scored from anywhere on the ground.', 'A goal scored directly from an outside kick-in does not count. The ball must touch another player first.', 'A goal scored directly from a corner kick counts, even if the ball does not touch another player.', 'Play starts and stops only on the referee\'s whistle.']],
  ['Substitutions', ['Rolling substitutions are allowed when play is stopped for a kick-in, corner kick or goal kick.', 'The referee or linesman must be informed before a substitution is made.', 'Substitutions must be made only after the referee\'s whistle.', 'All players in a team must get a chance to play the game.']],
]

export function Rules() {
  let n = 0
  return (
    <>
      <h1 className="text-4xl font-bold">Rules</h1>
      {rules.map(([title, items]) => (
        <Section key={title} title={title}>
          <ol className="space-y-2.5">{items.map((t) => <li key={t} className="flex gap-3"><span className="w-6 shrink-0 text-right font-display text-lg leading-6 font-semibold text-dim">{++n}</span><span>{t}</span></li>)}</ol>
        </Section>
      ))}
    </>
  )
}
