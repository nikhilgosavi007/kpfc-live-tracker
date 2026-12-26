import '@fontsource/barlow/latin-400.css'
import '@fontsource/barlow/latin-600.css'
import '@fontsource/barlow-condensed/latin-600.css'
import '@fontsource/barlow-condensed/latin-700.css'
import './index.css'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MotionConfig } from 'motion/react'
import { lazy, StrictMode, Suspense, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, NavLink, Outlet, Route, Routes, useLocation } from 'react-router'
import { startAnalytics } from './analytics'
import { isRehearsal, SnapshotContext, useSnapshotQuery } from './api'
import { CookieBar } from './CookieBar'
import { PracticeBar } from './Practice'
import { ErrorBoundary } from './ErrorBoundary'
import { Knockout } from './pages/Knockout'
import { Live } from './pages/Live'
import { MatchPage, Matches } from './pages/Matches'
import { More, Rules, Stats, TeamPage, Teams } from './pages/More'
import { Table } from './pages/Table'
import { VisitorTour } from './tour/VisitorTour'
import { useServerNow } from './util'

const Admin = lazy(() => import('./admin/Admin'))

function Shell() {
  const q = useSnapshotQuery()
  const { pathname } = useLocation()
  useEffect(() => { void window.scrollTo(0, 0) }, [pathname])
  if (!q.data) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-16 text-center">
        {q.isError ? (
          <>
            <h1 className="text-3xl">Scores can't be loaded</h1>
            <p className="mt-2 text-dim">{isRehearsal ? 'Log in as an organiser to use practice mode.' : 'Check your connection. This page keeps trying every few seconds.'}</p>
            {isRehearsal && <a className="mt-4 inline-block font-semibold text-pitch underline" href="/admin">Log in</a>}
          </>
        ) : <p className="text-dim">Loading scores</p>}
      </main>
    )
  }
  return (
    <SnapshotContext value={q.data}>
      {isRehearsal && <PracticeBar />}
      {q.isError && <Stale at={q.dataUpdatedAt} />}
      <Outlet />
    </SnapshotContext>
  )
}

function Stale({ at }: { at: number }) {
  const { data } = useSnapshotQuery()
  const age = Math.round((useServerNow(data!) - data!.offset - at) / 1000)
  return (
    <div role="status" className="sticky top-(--bar,0px) z-30 bg-amber px-4 py-2 text-center text-sm font-semibold text-night">
      Reconnecting. Last updated {age < 90 ? `${age} seconds` : `${Math.round(age / 60)} minutes`} ago.
    </div>
  )
}

const tabs = [['/', 'Live'], ['/matches', 'Matches'], ['/table', 'Table'], ['/knockout', 'Knockout'], ['/teams', 'Teams'], ['/more', 'More']] as const

function Public() {
  const { pathname } = useLocation()
  useEffect(startAnalytics, [])
  return (
    <>
      <header className="mx-auto flex max-w-2xl items-center gap-2 px-4 pt-4 pb-3">
        <Link to="/" className="flex items-center gap-2.5 font-display text-2xl font-bold"><img src="/crest.webp" alt="" className="h-12 w-auto" />KPFC live</Link>
      </header>
      <main className="mx-auto max-w-2xl px-4 pb-32"><ErrorBoundary key={pathname}><Outlet /></ErrorBoundary></main>
      <VisitorTour><CookieBar /></VisitorTour>
      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-rail bg-stand pb-[env(safe-area-inset-bottom)]" aria-label="Main">
        <div className="mx-auto flex max-w-2xl">
          {tabs.map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `flex-auto border-t-[3px] px-1 py-3 text-center font-display text-lg font-semibold ${isActive ? 'border-pitch text-chalk' : 'border-transparent text-dim'}`}>{label}</NavLink>
          ))}
        </div>
      </nav>
    </>
  )
}

const client = new QueryClient()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <MotionConfig reducedMotion="user">
        <BrowserRouter basename={isRehearsal ? '/rehearsal' : '/'}>
          <ErrorBoundary><Suspense fallback={null}>
            <Routes>
              <Route element={<Shell />}>
                <Route element={<Public />}>
                  <Route index element={<Live />} />
                  <Route path="matches" element={<Matches />} />
                  <Route path="match/:number" element={<MatchPage />} />
                  <Route path="table" element={<Table />} />
                  <Route path="knockout" element={<Knockout />} />
                  <Route path="more" element={<More />} />
                  <Route path="stats" element={<Stats />} />
                  <Route path="teams" element={<Teams />} />
                  <Route path="team/:code" element={<TeamPage />} />
                  <Route path="rules" element={<Rules />} />
                  <Route path="*" element={<p className="pt-10">This page doesn't exist. <Link className="font-semibold text-pitch underline underline-offset-4" to="/">Go to live scores</Link></p>} />
                </Route>
              </Route>
              <Route path="admin/*" element={<Admin shell={<Shell />} />} />
            </Routes>
          </Suspense></ErrorBoundary>
        </BrowserRouter>
      </MotionConfig>
    </QueryClientProvider>
  </StrictMode>,
)
