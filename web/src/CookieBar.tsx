import { setCookieChoice, useCookieChoice } from './analytics'
import { isRehearsal } from './api'
import { smallBtn, tapRow } from './ui'

/** Asks once whether this visitor may be counted. Both answers weigh the same. */
export function CookieBar() {
  const choice = useCookieChoice()
  if (choice || isRehearsal) return null
  const button = `${smallBtn} flex-1 justify-center`
  return (
    <section aria-label="Cookies" className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 px-3">
      <div className="mx-auto max-w-2xl rounded-xl border border-rail bg-stand p-4 shadow-lg">
        <h2 className="text-xl">Can we count your visit?</h2>
        <p className="mt-1 text-sm text-dim">Microsoft Clarity uses cookies to show us how many people visit and how they use the pages. If you say no, nothing is recorded.</p>
        <div className="mt-3 flex gap-3">
          <button onClick={() => setCookieChoice('no')} className={button}>No</button>
          <button onClick={() => setCookieChoice('yes')} className={button}>Yes, that's fine</button>
        </div>
      </div>
    </section>
  )
}

/** Changes the answer later. */
export function CountSwitch() {
  const on = useCookieChoice() === 'yes'
  return (
    <button onClick={() => setCookieChoice(on ? 'no' : 'yes')} role="switch" aria-checked={on} className={`${tapRow} flex min-h-16 w-full items-center justify-between gap-4 py-3 text-left`}>
      <span><span className="block font-display text-2xl font-semibold">Count my visits</span><span className="text-dim">Shows us how the site is used, with cookies</span></span>
      <span className={`flex h-8 w-14 shrink-0 rounded-full p-1 ${on ? 'justify-end bg-pitch' : 'bg-rail'}`}><span className="size-6 rounded-full bg-white" /></span>
    </button>
  )
}
