import { AnimatePresence, motion, usePresence } from 'motion/react'
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { ApiError, call, useRefresh } from '../api'

type Act = <T = unknown>(method: string, path: string, body?: unknown) => Promise<T | undefined>
interface Kit { act: Act; busy: boolean; undo: (text: string, eventId: string) => void }
const Ctx = createContext<Kit>(null!)
export const useKit = () => useContext(Ctx)

interface Failure { message: string; retry?: () => void }

/** Runs saves one at a time, shows failures, and offers undo. */
export function KitProvider({ onLoggedOut, children }: { onLoggedOut: () => void; children: ReactNode }) {
  const refresh = useRefresh()
  const [busy, setBusy] = useState(false)
  const queue = useRef<Promise<unknown>>(undefined)
  const [failure, setFailure] = useState<Failure>()
  const [snack, setSnack] = useState<{ text: string; eventId: string }>()

  // Resolves to undefined when the save failed; the banner then explains why.
  // A second POST while one is in flight is a double tap and is dropped; edits wait their turn.
  const act: Act = useCallback(async (method, path, body) => {
    if (method === 'POST' && queue.current) return undefined
    const before = queue.current
    let release!: () => void
    const mine = new Promise<void>((r) => { release = r })
    queue.current = mine
    setBusy(true)
    let refreshed: Promise<unknown> | undefined
    try {
      await before
      const out = await call(method, path, body)
      setFailure(undefined)
      // Answer straight away; buttons stay locked until the fresh data is in.
      refreshed = refresh()
      return (out ?? {}) as never
    } catch (e) {
      const err = e as ApiError
      if (err.status === 401) onLoggedOut()
      else {
        const unsure = err.status === 0 || err.status >= 500
        // Only retry what is safe to send twice. For a goal or card, tapping the player again is the retry.
        const safe = unsure && (method !== 'POST' || /\/(confirm|shootout)$/.test(path))
        setFailure({ message: err.message, retry: safe ? () => void act(method, path, body) : undefined })
        refreshed = refresh()
      }
      return undefined
    } finally {
      void Promise.resolve(refreshed).finally(() => {
        release()
        if (queue.current === mine) {
          queue.current = undefined
          setBusy(false)
        }
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const undo = useCallback((text: string, eventId: string) => setSnack({ text, eventId }), [])
  useEffect(() => {
    if (!snack) return
    const t = setTimeout(() => setSnack(undefined), 5000)
    return () => clearTimeout(t)
  }, [snack])

  return (
    <Ctx value={{ act, busy, undo }}>
      {children}
      <AnimatePresence>
        {snack && (
          <motion.div role="status" initial={{ y: 80 }} animate={{ y: 0 }} exit={{ y: 120 }} className="fixed inset-x-4 bottom-4 z-30 mx-auto flex max-w-md items-center justify-between gap-3 rounded-lg bg-chalk py-2 pr-2 pl-4 text-night">
            <span className="font-semibold">{snack.text}</span>
            <button className="min-h-11 rounded-md bg-night px-4 font-semibold text-chalk" onClick={() => { void act('DELETE', `/admin/events/${snack.eventId}`); setSnack(undefined) }}>Undo</button>
          </motion.div>
        )}
      </AnimatePresence>
      {failure && <FailureDialog failure={failure} onClose={() => setFailure(undefined)} />}
    </Ctx>
  )
}

/** A modal dialog, so it sits above any open sheet. */
function FailureDialog({ failure, onClose }: { failure: Failure; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog ref={ref} role="alertdialog" aria-label="Not saved" onCancel={(e) => { e.preventDefault(); onClose() }} className="alert mx-auto mt-4 w-[calc(100%-2rem)] max-w-md rounded-lg bg-[#c4202a] p-5 text-white">
      <h2 className="text-3xl font-bold">Not saved</h2>
      <p className="mt-1 text-lg">{failure.message}</p>
      <div className="mt-4 flex gap-3">
        {failure.retry && <button className="min-h-12 flex-1 rounded-md bg-white font-semibold text-[#8d1119]" onClick={() => { onClose(); failure.retry!() }}>Try again</button>}
        <button className="min-h-12 flex-1 rounded-md border border-white font-semibold" onClick={onClose}>Close</button>
      </div>
    </dialog>
  )
}

const CLOSE_MS = 200

/** Panel that slides up from the bottom. Render it inside AnimatePresence so it can slide away again. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [present, remove] = usePresence()

  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    return () => d.close()
  }, [])

  useEffect(() => {
    if (present) return
    const t = setTimeout(remove, CLOSE_MS)
    return () => clearTimeout(t)
  }, [present, remove])

  // When the content changes height, glide to the new height instead of jumping.
  useEffect(() => {
    const el = panel.current!
    let last = el.offsetHeight
    const watch = new ResizeObserver(() => {
      const delta = el.offsetHeight - last
      last = el.offsetHeight
      if (Math.abs(delta) < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return
      el.animate([{ transform: `translateY(${delta}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' })
    })
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  return (
    <dialog ref={ref} aria-label={title} data-closing={present ? undefined : ''} onCancel={(e) => { e.preventDefault(); onClose() }} onClick={(e) => e.target === ref.current && onClose()}
      className="sheet mt-auto mb-0 w-full max-w-none bg-transparent p-0 text-chalk sm:mx-auto sm:max-w-lg">
      <div ref={panel} className="sheet-panel max-h-[88dvh] overflow-y-auto overscroll-contain rounded-t-2xl bg-stand p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-2xl">{title}</h2><button onClick={onClose} className="min-h-11 rounded-md px-3 font-semibold text-dim">Close</button></div>
        {children}
      </div>
    </dialog>
  )
}

export function Confirm({ title, text, yes, danger, onYes, onClose }: { title: string; text: string; yes: string; danger?: boolean; onYes: () => void; onClose: () => void }) {
  return (
    <Sheet title={title} onClose={onClose}>
      <p className="mb-5 text-dim">{text}</p>
      <div className="flex gap-3">
        <button onClick={onClose} className={`${btn} flex-1`}>Cancel</button>
        <button autoFocus onClick={() => { onClose(); onYes() }} className={`min-h-14 flex-1 rounded-lg font-display text-xl font-semibold ${danger ? 'bg-[#c4202a] text-white' : 'bg-pitch text-on-pitch'}`}>{yes}</button>
      </div>
    </Sheet>
  )
}

export const btn = 'min-h-14 rounded-lg border border-rail bg-stand px-4 font-display text-xl font-semibold transition-opacity disabled:opacity-50 disabled:delay-300'
export const primary = 'min-h-16 w-full rounded-lg bg-pitch font-display text-2xl font-bold text-on-pitch transition-opacity disabled:opacity-50 disabled:delay-300'
export const field = 'min-h-12 w-full rounded-md border border-rail bg-night px-3 text-lg text-chalk'
