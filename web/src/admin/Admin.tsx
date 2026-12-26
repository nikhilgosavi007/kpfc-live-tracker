import { AnimatePresence } from 'motion/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { Link, Outlet, Route, Routes, useLocation, useMatch } from 'react-router'
import { ApiError, call, currentMatch, isRehearsal, slug, upcoming, useData } from '../api'
import type { Player, Team } from '../types'
import { Chevron, MatchRow, matchTitle, rows, Section, Shirt, smallBtn, tapRow } from '../ui'
import { ErrorBoundary } from '../ErrorBoundary'
import { Console } from './Console'
import { Demo, DemoButton } from './Demo'
import { LiveStrip, OrganiserBar } from './Nav'
import { primeAudio } from './timekeeper'
import { Knockout } from '../pages/Knockout'
import { Stats, TeamPage } from '../pages/More'
import { Table } from '../pages/Table'
import { btn, field, KitProvider, primary, Sheet, useKit } from './kit'

export default function Admin({ shell }: { shell: ReactElement }) {
  const qc = useQueryClient()
  const me = useQuery({
    queryKey: ['me'], staleTime: Infinity,
    queryFn: () => call<{ username: string }>('GET', '/admin/me').catch((e: ApiError) => { if (e.status === 401) return null; throw e }),
  })
  if (me.isPending) return null
  if (me.isError) return <main className="p-6"><p className="mb-4">The server can't be reached.</p><button className={btn} onClick={() => void me.refetch()}>Try again</button></main>
  if (!me.data) return <Login onDone={() => void qc.invalidateQueries()} />
  return (
    <KitProvider onLoggedOut={() => qc.setQueryData(['me'], null)}>
      <Routes>
        <Route element={shell}>
          <Route path="demo" element={<Demo />} />
          <Route element={<Frame />}>
            <Route index element={<Home />} />
            <Route path="match/:number" element={<Console />} />
            <Route path="teams" element={<EditTeams />} />
            <Route path="table" element={<Table />} />
            <Route path="knockout" element={<Knockout />} />
            <Route path="stats" element={<Stats />} />
            <Route path="team/:code" element={<TeamPage />} />
            <Route path="*" element={<Home />} />
          </Route>
        </Route>
      </Routes>
    </KitProvider>
  )
}

function Frame() {
  const { pathname } = useLocation()
  const onMatch = useMatch('/admin/match/:number')
  return (
    <div onPointerDown={primeAudio}>
      <header className="mx-auto flex max-w-lg items-center justify-between px-4 py-3">
        <span className="font-display text-xl font-bold">Organiser</span>
        <Link to="/" className={smallBtn}>Public site<Chevron /></Link>
      </header>
      <main className="mx-auto max-w-lg px-4 pb-32">{!onMatch && <LiveStrip />}<ErrorBoundary key={pathname}><Outlet /></ErrorBoundary></main>
      <OrganiserBar />
    </div>
  )
}

function Login({ onDone }: { onDone: () => void }) {
  const [f, setF] = useState({ username: '', password: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <main className="mx-auto max-w-sm px-4 pt-16">
      <img src="/crest.webp" alt="KPFC" className="mb-5 h-28 w-auto" />
      <h1 className="text-4xl font-bold">Organiser login</h1>
      <form className="mt-6 space-y-4" onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        setError('')
        try { await call('POST', '/admin/login', f); onDone() } catch (x) { setError((x as Error).message) }
        setBusy(false)
      }}>
        <label className="block"><span className="mb-1 block text-dim">Username</span><input required autoComplete="username" autoCapitalize="none" autoCorrect="off" className={field} value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} /></label>
        <label className="block"><span className="mb-1 block text-dim">Password</span><input required type="password" autoComplete="current-password" className={field} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></label>
        {error && <p role="alert" className="font-semibold text-card-red">{error}</p>}
        <button disabled={busy} className={primary}>Log in</button>
      </form>
      <Link to="/" className={`${smallBtn} mt-6`}><Chevron back />Back to live scores</Link>
    </main>
  )
}

function Home() {
  const { s } = useData()
  const { act } = useKit()
  const qc = useQueryClient()
  const pinned = currentMatch(s) ?? upcoming(s)[0]
  const tied = s.leagueComplete && s.standings.some((r) => r.tieUnresolved)
  return (
    <>
      {tied && <Tiebreak />}
      {pinned && (
        <Link to={`/admin/match/${pinned.number}`} className={`${primary} flex flex-col items-center justify-center py-4 leading-tight`}>
          {pinned.status === 'live' ? 'Continue' : pinned.status === 'ended' ? 'Confirm' : 'Open'} {matchTitle(pinned).replace(/^./, (c) => c.toLowerCase())}
        </Link>
      )}
      <DemoButton />
      <Section title="All matches">
        <div className={rows}>
          {s.matches.map((m) => <MatchRow key={m.id} m={m} />)}
        </div>
      </Section>
      <Section title="Tools">
        <div className="space-y-4">
          <Link to="/admin/teams" className={`${btn} grid w-full place-items-center`}>Edit teams and players</Link>
          <div className="grid grid-cols-2 gap-3">
            <a href={`/api/admin/t/${slug}/export.csv`} className={`${btn} grid place-items-center`}>Export CSV</a>
            <a href={`/api/admin/t/${slug}/export.json`} className={`${btn} grid place-items-center`}>Export JSON</a>
          </div>
          {s.leagueComplete && !tied && <button className={`${btn} w-full`} onClick={() => void act('PUT', `/admin/t/${slug}/tiebreak`, { order: [] })}>Clear league shootout order</button>}
          <a href={isRehearsal ? '/admin' : '/rehearsal/admin'} className={`${btn} grid w-full place-items-center`}>{isRehearsal ? 'Leave the rehearsal' : 'Practise in the rehearsal'}</a>
          <button className={`${btn} w-full`} onClick={async () => { if (await act('POST', '/admin/logout', {})) qc.setQueryData(['me'], null) }}>Log out</button>
        </div>
      </Section>
    </>
  )
}

function Tiebreak() {
  const { s, team } = useData()
  const { act, busy } = useKit()
  const [order, setOrder] = useState<number[]>([])
  const tied = s.standings.filter((r) => r.tieUnresolved)
  return (
    <div className="mb-5 rounded-lg border-2 border-amber bg-stand p-4">
      <h2 className="text-2xl">Teams are level in the table</h2>
      <p className="mb-3 text-dim">Hold a shootout, then tap the teams in the order they finished.</p>
      <div className="space-y-3.5">
        {tied.map((r) => {
          const at = order.indexOf(r.teamId)
          return (
            <button key={r.teamId} onClick={() => setOrder(at >= 0 ? order.filter((x) => x !== r.teamId) : [...order, r.teamId])} className={`${btn} flex w-full items-center gap-3`}>
              <span className="w-6">{at >= 0 ? at + 1 : ''}</span><Shirt team={team(r.teamId)} />{team(r.teamId)?.name}
            </button>
          )
        })}
      </div>
      <button disabled={busy || order.length !== tied.length} onClick={() => void act('PUT', `/admin/t/${slug}/tiebreak`, { order })} className={`${primary} mt-4`}>Save order</button>
    </div>
  )
}

function EditTeams() {
  const { s } = useData()
  const [edit, setEdit] = useState<{ team: Team; player?: Player; add?: boolean }>()
  return (
    <>
      <h1 className="text-3xl font-bold">Teams and players</h1>
      {s.teams.map((t) => (
        <Section key={t.id} title={t.name} aside={<button className={smallBtn} onClick={() => setEdit({ team: t })}>Edit team</button>}>
          <div className={rows}>
            {t.players.map((p) => (
              <button key={p.id} onClick={() => setEdit({ team: t, player: p })} className={`${tapRow} flex min-h-12 w-full items-center gap-2 text-left`}>
                <span className="flex-1 font-semibold">{p.name}</span><span className="text-sm text-dim">{p.isCaptain ? 'captain' : p.added ? 'added on match day' : ''}</span><Chevron />
              </button>
            ))}
          </div>
          <button onClick={() => setEdit({ team: t, add: true })} className={`${btn} mt-4 w-full`}>Add player</button>
        </Section>
      ))}
      <AnimatePresence>{edit && <EditName key="edit" {...edit} onClose={() => setEdit(undefined)} />}</AnimatePresence>
    </>
  )
}

function EditName({ team, player, add, onClose }: { team: Team; player?: Player; add?: boolean; onClose: () => void }) {
  const { act, busy } = useKit()
  const [name, setName] = useState(add ? '' : (player ?? team).name)
  const [captain, setCaptain] = useState(team.players.find((p) => p.isCaptain)?.id ?? 0)
  const save = async () => {
    const ok = add ? await act('POST', `/admin/teams/${team.id}/players`, { name })
      : player ? await act('PATCH', `/admin/players/${player.id}`, { name })
      : await act('PATCH', `/admin/teams/${team.id}`, { name, ...(captain ? { captainId: captain } : {}) })
    if (ok) onClose()
  }
  return (
    <Sheet title={add ? `Add player to ${team.name}` : player ? 'Edit player' : 'Edit team'} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save() }}>
        <label className="block"><span className="mb-1 block text-dim">Name</span><input required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} className={field} /></label>
        {!add && !player && (
          <label className="block"><span className="mb-1 block text-dim">Captain</span>
            <select value={captain} onChange={(e) => setCaptain(+e.target.value)} className={field}>{team.players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          </label>
        )}
        <button disabled={busy} className={primary}>{add ? 'Add player' : 'Save changes'}</button>
      </form>
    </Sheet>
  )
}
