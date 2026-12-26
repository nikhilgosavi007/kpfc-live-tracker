import { useQueryClient } from '@tanstack/react-query'
import { AnimatePresence } from 'motion/react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { isRehearsal, slug, useData } from '../api'
import { CountSwitch } from '../CookieBar'
import { Chevron, rows, Section, tapRow } from '../ui'
import { DemoButton } from './Demo'
import { btn, Confirm, primary, Sheet, useKit } from './kit'

const row = `${tapRow} flex min-h-16 w-full items-center justify-between gap-4 py-3 text-left`
const Label = ({ title, text }: { title: string; text: string }) => (
  <span><span className="block text-lg leading-tight font-semibold">{title}</span><span className="text-sm text-dim">{text}</span></span>
)

export function Tools() {
  const { s } = useData()
  const { act } = useKit()
  const qc = useQueryClient()
  const [open, setOpen] = useState<'enter' | 'restart' | 'order'>()
  const close = () => setOpen(undefined)
  const group = (title: string, children: ReactNode) => <Section title={title}><div className={rows}>{children}</div></Section>
  return (
    <>
      <h1 className="text-4xl font-bold">Tools</h1>
      {group('Learn and practise', (
        <>
          <DemoButton />
          {isRehearsal
            ? <button className={row} onClick={() => setOpen('restart')}><Label title="Start practice over" text="Clears everything entered in practice mode" /><Chevron /></button>
            : <button className={row} onClick={() => setOpen('enter')}><Label title="Practice mode" text="Try everything on a copy of the tournament" /><Chevron /></button>}
        </>
      ))}
      {group('Teams', <Link to="/admin/teams" className={row}><Label title="Edit teams and players" text="Fix names, change captains, add players" /><Chevron /></Link>)}
      {s.leagueComplete && !s.standings.some((r) => r.tieUnresolved) && group('League', (
        <button className={row} onClick={() => setOpen('order')}><Label title="Clear league shootout order" text="Only if you entered the order of level teams wrongly" /><Chevron /></button>
      ))}
      {group('Save a copy', (
        <div className="grid grid-cols-2 gap-3">
          <a href={`/api/admin/t/${slug}/export.csv`} className={`${btn} grid place-items-center`}>CSV</a>
          <a href={`/api/admin/t/${slug}/export.json`} className={`${btn} grid place-items-center`}>JSON</a>
        </div>
      ))}
      {!isRehearsal && group('Site statistics', <CountSwitch />)}
      <button className={`${btn} mt-10 w-full`} onClick={async () => { if (await act('POST', '/admin/logout', {})) qc.setQueryData(['me'], null) }}>Log out</button>

      <AnimatePresence>
        {open === 'enter' && (
          <Sheet key="enter" title="Before you practise" onClose={close}>
            <ul className="space-y-3 text-lg">
              <li><strong className="font-semibold">It's a copy.</strong> The real matches, table and stats don't change.</li>
              <li><strong className="font-semibold">Visitors can't see it.</strong> Other organisers can, and they share the same copy.</li>
              <li><strong className="font-semibold">It isn't kept.</strong> Everything you enter is deleted when you exit.</li>
              <li><strong className="font-semibold">You'll know you're in it.</strong> The screen has an orange frame, with Exit practice at the top.</li>
            </ul>
            <div className="mt-6 flex gap-3">
              <button onClick={close} className={`${btn} flex-1`}>Not now</button>
              <a href="/rehearsal/admin" className={`${primary} grid min-h-14 flex-1 place-items-center text-xl`}>Start practice</a>
            </div>
          </Sheet>
        )}
        {open === 'restart' && <Confirm key="restart" title="Start practice over?" text="Everything entered in practice mode is deleted. The real tournament isn't touched." yes="Start over" onYes={() => void act('POST', '/admin/rehearsal/reset', {})} onClose={close} />}
        {open === 'order' && <Confirm key="order" danger title="Clear the shootout order?" text="Teams that finished level need their order entered again before the semi-finals." yes="Clear order" onYes={() => void act('PUT', `/admin/t/${slug}/tiebreak`, { order: [] })} onClose={close} />}
      </AnimatePresence>
    </>
  )
}
