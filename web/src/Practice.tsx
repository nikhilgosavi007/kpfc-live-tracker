import { AnimatePresence } from 'motion/react'
import { useEffect, useState } from 'react'
import { btn, Sheet } from './admin/kit'
import { ApiError, call } from './api'

/** Always visible in practice mode: an orange frame, and a bar with the way out. */
export function PracticeBar() {
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    document.documentElement.style.setProperty('--bar', '3.5rem') // sticky things sit below the bar
    return () => { document.documentElement.style.removeProperty('--bar') }
  }, [])
  return (
    <>
      <div className="pointer-events-none fixed inset-0 z-40 border-[5px] border-[#ffb938]" aria-hidden />
      <div className="sticky top-0 z-30 bg-[#ffb938] text-[#0b1636]">
        <div className="mx-auto flex h-14 max-w-2xl items-center justify-between gap-3 px-4">
          <span className="leading-tight"><span className="block font-display text-xl leading-none font-bold">Practice mode</span><span className="text-sm">Nothing here is real</span></span>
          <button onClick={() => setLeaving(true)} className="min-h-10 rounded-lg bg-[#0b1636] px-4 font-semibold text-white active:opacity-80">Exit practice</button>
        </div>
      </div>
      <AnimatePresence>{leaving && <ExitPractice key="exit" onClose={() => setLeaving(false)} />}</AnimatePresence>
    </>
  )
}

function ExitPractice({ onClose }: { onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const exit = async () => {
    setBusy(true)
    setError('')
    try {
      await call('POST', '/admin/rehearsal/reset', {})
    } catch (e) {
      // Logged out meanwhile: nothing to clear with, but leaving must still work.
      if ((e as ApiError).status !== 401) {
        setError((e as Error).message)
        setBusy(false)
        return
      }
    }
    location.href = '/admin'
  }
  return (
    <Sheet title="Exit practice?" onClose={onClose}>
      <p className="text-lg">Everything you entered here is deleted, and you go back to the <strong className="font-semibold">real tournament</strong>.</p>
      {error && <p role="alert" className="mt-3 font-semibold text-card-red">Not cleared: {error}. <a href="/admin" className="underline underline-offset-4">Exit without clearing</a></p>}
      <div className="mt-6 flex gap-3">
        <button onClick={onClose} className={`${btn} flex-1`}>Keep practising</button>
        <button disabled={busy} onClick={() => void exit()} className={`${btn} key-go flex-1`}>Exit and delete</button>
      </div>
    </Sheet>
  )
}
