import { motion } from 'motion/react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useBase, useData } from '../api'
import { LiveBadge, Shirt } from '../ui'
import { signed } from '../util'

const formStyle = { W: 'bg-pitch text-on-pitch', D: 'bg-rail text-chalk', L: 'border border-card-red text-card-red' }
const formWord = { W: 'won', D: 'drew', L: 'lost' }

export function Table() {
  const { s, team } = useData()
  const go = useNavigate()
  const base = useBase()
  const [round, setRound] = useState(0) // 0 = now
  const rows = round ? s.rounds[round - 1] : s.standings
  const live = !round && rows.some((r) => r.live)
  const finished = (r: number) => s.matches.filter((m) => m.round === r).every((m) => m.status === 'confirmed')
  const th = 'pb-2 pl-1.5 text-right font-normal'
  const td = 'py-2.5 pl-1.5 text-right tabular-nums'

  return (
    <>
      <div className="flex items-baseline justify-between"><h1 className="text-4xl font-bold">Table</h1>{live && <LiveBadge>Changing live</LiveBadge>}</div>
      <div className="mt-4 flex gap-1.5" role="group" aria-label="Show the table after">
        {[0, ...s.rounds.map((_, i) => i + 1)].map((r) => (
          <button key={r} onClick={() => setRound(r)} aria-pressed={round === r} disabled={r > 0 && !finished(r)}
            className="key min-h-11 flex-1 font-display text-lg font-semibold disabled:opacity-35">
            {r === 0 ? 'Now' : `R${r}`}
          </button>
        ))}
      </div>
      <table data-tour="table" className="mt-5 w-full">
        <caption className="sr-only">{round ? `League table after round ${round}` : 'League table now'}</caption>
        <thead className="text-sm text-dim">
          <tr>
            <th className="w-6" aria-label="Position" /><th className="pb-2 text-left font-normal">Team</th>
            {[['P', 'Played'], ['W', 'Won'], ['D', 'Drawn'], ['L', 'Lost'], ['GF', 'Goals for'], ['GA', 'Goals against'], ['GD', 'Goal difference'], ['Pts', 'Points']].map(([a, b]) => <th key={a} className={th}><abbr title={b} className="no-underline">{a}</abbr></th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const t = team(r.teamId)!
            return (
              <motion.tr key={r.teamId} layout="position" onClick={() => go(`${base}/team/${t.code}`)}
                className={`cursor-pointer active:bg-stand ${r.position === 4 ? 'border-t-2 border-dashed border-pitch' : 'border-t border-rail'}`}>
                <td className="font-display text-xl font-bold">{r.position}</td>
                <th scope="row" className="max-w-24 py-2.5 text-left">
                  <span className="flex items-center gap-2"><Shirt team={t} size={22} /><span className="leading-tight font-semibold"><Link to={`${base}/team/${t.code}`} onClick={(e) => e.stopPropagation()} className="underline decoration-pitch decoration-2 underline-offset-4">{t.name}</Link>{!round && r.live && <span className="block"><LiveBadge /></span>}</span></span>
                </th>
                <td className={td}>{r.played}</td><td className={td}>{r.won}</td><td className={td}>{r.drawn}</td><td className={td}>{r.lost}</td>
                <td className={`${td} text-dim`}>{r.gf}</td><td className={`${td} text-dim`}>{r.ga}</td><td className={td}>{signed(r.gd)}</td>
                <td className={`${td} font-display text-2xl font-bold`}>{r.points}</td>
              </motion.tr>
            )
          })}
        </tbody>
      </table>
      <p className="mt-3 text-sm text-dim">Tap a team to see its players. The top 3 go through to the knockout. Level teams are split by goal difference, goals scored, then their matches against each other.</p>
      {s.leagueComplete && rows.some((r) => r.tieUnresolved) && <p className="mt-2 text-sm font-semibold text-amber">Some teams are still level. A penalty shootout decides their order.</p>}

      {rows.some((r) => r.played > 0) && (
        <section className="mt-8">
          <h2 className="mb-1 text-2xl">Results so far</h2>
          <p className="mb-2 text-sm text-dim">Oldest match first.</p>
          {rows.map((r) => (
            <div key={r.teamId} className="flex items-center gap-3 py-1.5">
              <Shirt team={team(r.teamId)} size={22} /><span className="flex-1 font-semibold">{team(r.teamId)!.name}</span>
              <span className="flex gap-1">{r.form.map((f, i) => <span key={i} title={formWord[f]} className={`grid size-7 place-items-center rounded text-sm font-semibold ${formStyle[f]}`}>{f}</span>)}</span>
            </div>
          ))}
        </section>
      )}
    </>
  )
}
