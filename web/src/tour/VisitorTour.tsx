import { useEffect, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { isRehearsal, useData } from '../api'
import { Tour, type TourStep } from './Tour'

const KEY = 'tour-seen'
const START = 'start-visitor-tour'
export const startVisitorTour = () => window.dispatchEvent(new Event(START))

const steps: (TourStep & { at: string })[] = [
  { at: '/', art: 'crest', title: 'Welcome to KPFC live', body: 'Follow every goal of the tournament as it happens. Want a quick look around? It takes under a minute.', next: 'Show me' },
  { at: '/', target: 'pitch', art: 'ball', title: 'The match right now', body: 'Score and clock, live. Each shirt stands at the end where the team really plays. New goals appear by themselves.' },
  { at: '/', target: 'next-up', art: 'clock', title: 'Who plays next', body: 'The coming matches with their times, and any player who is suspended.' },
  { at: '/matches', target: 'match', art: 'list', title: 'Every match', body: 'Tap a match to see who scored, the cards and both squads.' },
  { at: '/table', target: 'table', art: 'table', title: 'The table', body: 'It moves while a match is being played. The top 3 go through. Use R1 to R6 to look back at earlier rounds.' },
  { at: '/knockout', target: 'sf1', art: 'knockout', title: 'The way to the final', body: 'Shows who would play whom if the league ended now. The real teams lock in as results come.' },
  { at: '/teams', target: 'team', art: 'shirts', title: 'Teams and players', body: 'Tap a team for its players, with their goals, assists and cards.' },
  { at: '/more', target: 'light', art: 'sun', title: 'Hard to read in the sun?', body: 'Switch on light mode here. You can also find the stats, the rules and this tour again.' },
  { at: '/', art: 'check', title: 'That\'s it', body: 'Enjoy the matches. Keep this page open and the score updates by itself.', next: 'Watch live' },
]

/** Children show only while the tour isn't running. */
export function VisitorTour({ children }: { children?: ReactNode }) {
  const { s } = useData()
  const { pathname } = useLocation()
  const go = useNavigate()
  const [index, setIndex] = useState<number>()

  // Offer it once, on the first visit to the front page.
  useEffect(() => {
    if (pathname !== '/' || isRehearsal) return
    try { if (!localStorage.getItem(KEY)) setIndex(0) } catch { /* can't remember, so don't nag */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    const start = () => { go('/'); setIndex(0) }
    window.addEventListener(START, start)
    return () => window.removeEventListener(START, start)
  }, [go])

  if (index === undefined || !s) return children
  const show = (i: number) => {
    if (steps[i].at !== pathname) go(steps[i].at)
    setIndex(i)
  }
  const close = () => {
    try { localStorage.setItem(KEY, '1') } catch { /* private mode */ }
    setIndex(undefined)
    if (pathname !== '/') go('/')
  }
  return <Tour steps={steps} index={index} onIndex={show} onClose={close} />
}
