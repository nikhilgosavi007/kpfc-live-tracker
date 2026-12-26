import { usePresence } from 'motion/react'
import { createContext, useCallback, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ApiError, call, useRefresh } from '../api'

export type Act = <T = unknown>(method: string, path: string, body?: unknown) => Promise<T | undefined>
interface Kit { act: Act; busy: boolean; demo?: boolean }
export const KitContext = createContext<Kit>({ act: async () => undefined, busy: false })
export const useKit = () => useContext(KitContext)

interface Failure { message: string; retry?: () => void }

/** Runs saves one at a time and shows failures. */
export function KitProvider({ onLoggedOut, children }: { onLoggedOut: () => void; children: ReactNode }) {
  const refresh = useRefresh()
  const [busy, setBusy] = useState(false)
  const queue = useRef<Promise<unknown>>(undefined)
  const [failure, setFailure] = useState<Failure>()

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

  return (
    <KitContext value={{ act, busy }}>
      {children}
      {failure && <FailureDialog failure={failure} onClose={() => setFailure(undefined)} />}
    </KitContext>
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
        {failure.retry && <button style={{ '--face': '#fff', '--edge': '#e2a5a9' } as CSSProperties} className="key min-h-12 flex-1 font-semibold text-[#8d1119]" onClick={() => { onClose(); failure.retry!() }}>Try again</button>}
        <button style={{ '--face': '#9c1720', '--edge': '#640b12' } as CSSProperties} className="key min-h-12 flex-1 font-semibold" onClick={onClose}>Close</button>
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
  const { demo } = useKit() // the tour's own overlay must stay usable above the panel

  useEffect(() => {
    const d = ref.current!
    if (!d.open) {
      if (demo) d.show()
      else d.showModal()
    }
    return () => d.close()
  }, [demo])

  // `remove` is a new function on every render, and the match clock re-renders the page
  // several times a second. Depending on it would restart this timer forever.
  const removeRef = useRef(remove)
  removeRef.current = remove
  useEffect(() => {
    if (present) return
    const t = setTimeout(() => removeRef.current?.(), CLOSE_MS)
    return () => clearTimeout(t)
  }, [present])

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
      className={`${demo ? 'fixed inset-x-0 top-auto bottom-0 z-30 ' : ''}sheet mt-auto mb-0 w-full max-w-none bg-transparent p-0 text-chalk sm:mx-auto sm:max-w-lg`}>
      <div ref={panel} className="sheet-panel max-h-[88dvh] overflow-y-auto overscroll-contain rounded-t-2xl bg-stand p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-2xl">{title}</h2><button onClick={onClose} className="key min-h-11 px-3.5 font-semibold">Close</button></div>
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
        <button data-tour="yes" autoFocus onClick={() => { onClose(); onYes() }} className={`key min-h-14 flex-1 font-display text-xl font-semibold ${danger ? 'key-stop' : 'key-go'}`}>{yes}</button>
      </div>
    </Sheet>
  )
}

export const btn = 'key min-h-14 px-4 font-display text-xl font-semibold disabled:opacity-50 disabled:delay-300'
export const primary = 'key key-go min-h-16 w-full font-display text-2xl font-bold disabled:opacity-50 disabled:delay-300'
export const field = 'min-h-12 w-full rounded-md border border-rail bg-night px-3 text-lg text-chalk'
