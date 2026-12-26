import { motion } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Art, type ArtName } from './Art'

export interface TourStep {
  title: string
  body: string
  art: ArtName
  /** data-tour name of the area to light up. Without one the card sits in the middle. */
  target?: string
  /** data-tour name of the button this step presses. The person can tap it, or Next does it. */
  press?: string
  next?: string
}

interface Box { x: number; y: number; w: number; h: number }
const PAD = 8, GAP = 58, EDGE = 12
const find = (name?: string) => (name ? document.querySelector<HTMLElement>(`[data-tour="${name}"]`) : null)
/** Height of the practice bar, which covers the top of the page. */
const barHeight = () => (document.documentElement.style.getPropertyValue('--bar') ? 56 : 0)
const spring = { type: 'spring', stiffness: 260, damping: 30 } as const

/** Dark overlay with a spotlight, an arrow and a card that explains one thing at a time. */
export function Tour({ steps, index, onIndex, onClose, onBack }: {
  steps: TourStep[]; index: number; onIndex: (i: number) => void; onClose: () => void; onBack?: (from: number) => void
}) {
  const step = steps[index]
  const last = index === steps.length - 1
  const [box, setBox] = useState<Box>()
  const [ready, setReady] = useState(!step.target)
  const [pressing, setPressing] = useState(false)
  const [cardH, setCardH] = useState(230)
  const [view, setView] = useState({ w: innerWidth, h: innerHeight })
  const card = useRef<HTMLDivElement>(null)
  const nextButton = useRef<HTMLButtonElement>(null)

  const forward = () => (last ? onClose() : onIndex(index + 1))
  const forwardRef = useRef(forward)
  forwardRef.current = forward

  // Room to scroll any target to the top, so the card always fits beneath it.
  useEffect(() => {
    const before = document.body.style.paddingBottom
    document.body.style.paddingBottom = '70vh'
    return () => { document.body.style.paddingBottom = before }
  }, [])

  // Find the target, bring it into view, and follow it once it has stopped moving.
  useEffect(() => {
    setPressing(false)
    if (!step.target) {
      setBox(undefined)
      setReady(true)
      return
    }
    setReady(false)
    let seen = '', scrolled = false
    const began = Date.now()
    const t = setInterval(() => {
      setView((v) => (v.w === innerWidth && v.h === innerHeight ? v : { w: innerWidth, h: innerHeight }))
      const el = find(step.target)
      if (!el) {
        // Nothing to show here right now (for example no later match): move on.
        if (Date.now() - began > 2500) { clearInterval(t); forwardRef.current() }
        return
      }
      if (!scrolled) {
        scrolled = true
        if (el.closest('dialog')) el.scrollIntoView({ block: 'nearest' })
        else if (!el.closest('nav')) window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - 28 - barHeight(), behavior: 'smooth' })
      }
      const r = el.getBoundingClientRect()
      const now = [r.x, r.y, r.width, r.height].map(Math.round).join()
      if (now === seen) {
        setBox((b) => (b && [b.x + PAD, b.y + PAD, b.w - PAD * 2, b.h - PAD * 2].join() === now ? b : { x: Math.round(r.x) - PAD, y: Math.round(r.y) - PAD, w: Math.round(r.width) + PAD * 2, h: Math.round(r.height) + PAD * 2 }))
        setReady(true)
      }
      seen = now
    }, 70)
    return () => clearInterval(t)
  }, [index, step.target])

  // Move on when the step's button is pressed, by a finger or by Next.
  useEffect(() => {
    if (!step.press) return
    let done = false
    const onClick = (e: MouseEvent) => {
      if (done || !(e.target as Element).closest?.(`[data-tour="${step.press}"]`)) return
      done = true
      setTimeout(() => forwardRef.current(), 260)
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [index, step.press])

  const next = () => {
    if (pressing) return
    if (!step.press) return forward()
    setPressing(true)
    setTimeout(() => {
      const el = find(step.press)
      if (el) el.click()
      else forward()
    }, 420)
  }
  const back = () => (onBack ? onBack(index) : onIndex(index - 1))

  useLayoutEffect(() => {
    const el = card.current!
    const w = new ResizeObserver(() => setCardH(el.offsetHeight))
    w.observe(el)
    return () => w.disconnect()
  }, [])
  useEffect(() => { if (ready) nextButton.current?.focus({ preventScroll: true }) }, [ready, index])

  const keys = useRef({ next, back, onClose })
  keys.current = { next, back, onClose }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') keys.current.onClose()
      if (e.key === 'ArrowRight') keys.current.next()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  // Card goes below the light if it fits, else above, else over whichever side is roomier.
  const width = Math.min(view.w - EDGE * 2, 420)
  let top = (view.h - cardH) / 2, side: 'below' | 'above' | undefined
  if (box) {
    const under = view.h - (box.y + box.h), over = box.y
    if (under >= cardH + GAP + EDGE) { side = 'below'; top = box.y + box.h + GAP }
    else if (over >= cardH + GAP + EDGE) { side = 'above'; top = box.y - GAP - cardH }
    else top = under >= over ? view.h - cardH - EDGE : EDGE
  }
  const cx = box ? box.x + box.w / 2 : view.w / 2
  const left = Math.min(Math.max(cx - width / 2, EDGE), view.w - width - EDGE)
  const light = box ?? { x: view.w / 2, y: view.h / 2, w: 0, h: 0 }
  const tappable = !!step.press && step.press === step.target
  const pressAt = box && tappable ? { x: cx, y: box.y + box.h / 2 } : undefined

  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[100]" role="dialog" aria-modal="true" aria-label={step.title}>
      {/* Everything outside the light is blocked; the light itself only when there is something to tap. */}
      {tappable && box ? (
        <>
          <div className="absolute inset-x-0 top-0 pointer-events-auto touch-none" style={{ height: Math.max(0, box.y) }} />
          <div className="absolute inset-x-0 bottom-0 pointer-events-auto touch-none" style={{ top: box.y + box.h }} />
          <div className="absolute left-0 pointer-events-auto touch-none" style={{ top: box.y, height: box.h, width: Math.max(0, box.x) }} />
          <div className="absolute right-0 pointer-events-auto touch-none" style={{ top: box.y, height: box.h, left: box.x + box.w }} />
        </>
      ) : <div className="absolute inset-0 pointer-events-auto touch-none" />}

      <motion.div className="pointer-events-none absolute top-0 left-0 rounded-2xl shadow-[0_0_0_200vmax_rgb(3_8_24/0.8)]" initial={false}
        animate={{ x: light.x, y: light.y, width: light.w, height: light.h }} transition={spring}>
        {box && <motion.div className="absolute inset-0 rounded-2xl border-[3px] border-[#ffd23b]" animate={{ scale: [1, 1.025, 1], opacity: [1, 0.6, 1] }} transition={{ duration: 1.5, repeat: Infinity }} />}
      </motion.div>

      {ready && box && side && <Arrow key={index} side={side} x={cx} from={side === 'below' ? top : top + cardH} to={side === 'below' ? box.y + box.h : box.y} w={view.w} />}
      {ready && pressAt && <Finger key={'f' + index} {...pressAt} pressing={pressing} />}

      <motion.div ref={card} className="tour-card pointer-events-auto absolute top-0 left-0 rounded-3xl bg-white p-4 text-[#0b1636]" style={{ width }} initial={{ opacity: 0, x: left, y: top + 24 }} animate={{ opacity: 1, x: left, y: top }} transition={spring}>
        <motion.div key={index} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.25 }}>
          <div className={step.target ? 'flex items-start gap-4' : 'flex flex-col items-center gap-3 pt-2 text-center'}>
            <Art name={step.art} />
            <div aria-live="polite">
              <h2 className="text-[1.7rem] leading-none font-bold">{step.title}</h2>
              <p className="mt-1.5 leading-snug">{step.body}</p>
            </div>
          </div>
        </motion.div>
        <div className="mt-4 mb-3.5 flex justify-center gap-1.5" role="img" aria-label={`Step ${index + 1} of ${steps.length}`}>
          {steps.map((_, i) => <motion.span key={i} className="h-2 rounded-full" initial={false} animate={{ width: i === index ? 22 : 8, backgroundColor: i <= index ? '#17804a' : '#cdd6ea' }} />)}
        </div>
        <div className="flex items-center gap-2.5 pb-1">
          {last ? <span className="flex-1" /> : <button onClick={onClose} className="min-h-12 flex-1 text-left font-semibold whitespace-nowrap text-[#4a5a86] underline underline-offset-4">Skip tour</button>}
          {index > 0 && <button onClick={back} className="key min-h-12 px-3.5 font-semibold min-[360px]:px-5">Back</button>}
          <button ref={nextButton} onClick={next} className="key key-go min-h-12 min-w-20 px-4 min-[360px]:min-w-28 font-display text-xl font-bold">{step.next ?? (last ? 'Done' : 'Next')}</button>
        </div>
      </motion.div>
    </div>,
    document.body,
  )
}

/** A hand-drawn arrow from the card to the light. */
function Arrow({ side, x, from, to, w }: { side: 'below' | 'above'; x: number; from: number; to: number; w: number }) {
  const dir = side === 'below' ? -1 : 1 // which way it points
  const tip = to - dir * 8, bend = x > w / 2 ? -34 : 34
  const draw = (delay: number, duration: number) => ({ initial: { pathLength: 0, opacity: 0 }, animate: { pathLength: 1, opacity: 1 }, transition: { delay, duration } })
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full" fill="none" stroke="#ffd23b" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <motion.g animate={{ y: [0, dir * 5, 0] }} transition={{ duration: 1.2, repeat: Infinity, delay: 0.6 }}>
        <motion.path d={`M${x + bend} ${from - dir * -4} Q${x + bend * 0.9} ${(from + tip) / 2} ${x} ${tip}`} {...draw(0.15, 0.35)} />
        <motion.path d={`M${x + (bend > 0 ? -5 : 5)} ${tip - dir * 15} L${x} ${tip} L${x + (bend > 0 ? 17 : -17)} ${tip - dir * 8}`} {...draw(0.45, 0.2)} />
      </motion.g>
    </svg>
  )
}

/** Shows where to tap, and taps when Next is used. */
function Finger({ x, y, pressing }: { x: number; y: number; pressing: boolean }) {
  return (
    <div className="pointer-events-none absolute top-0 left-0" style={{ transform: `translate(${x}px, ${y}px)` }}>
      <motion.span className="absolute -top-7 -left-7 size-14 rounded-full border-4 border-white" animate={{ scale: [0.4, 1.3], opacity: [0.9, 0] }} transition={{ duration: pressing ? 0.4 : 1.4, repeat: Infinity }} />
      <motion.svg width="46" height="46" viewBox="0 0 46 46" className="absolute -top-1 -left-3" initial={{ x: 40, y: 50, opacity: 0 }}
        animate={pressing ? { x: 0, y: 0, scale: 0.8, opacity: 1 } : { x: [10, 0, 10], y: [12, 0, 12], opacity: 1 }} transition={pressing ? { duration: 0.18 } : { duration: 1.4, repeat: Infinity }}>
        <path d="M11 4.500a4 4 0 0 1 8 0V19l12.500 2.800a6 6 0 0 1 4.600 7L34.500 38a7 7 0 0 1-6.900 5.500h-7.400a7 7 0 0 1-5.400-2.500L5.500 29.800a3.600 3.600 0 0 1 5.500-4.600Z" fill="#fff" stroke="#0b1636" strokeWidth="2.500" strokeLinejoin="round" />
      </motion.svg>
    </div>
  )
}
