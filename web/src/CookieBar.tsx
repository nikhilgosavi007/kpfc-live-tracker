import { setCookieChoice, useCookieChoice } from './analytics'
import { isRehearsal } from './api'
import { smallBtn } from './ui'

/** Asks once whether visits may be counted with cookies. Both answers weigh the same. */
export function CookieBar() {
  const choice = useCookieChoice()
  if (choice || isRehearsal) return null
  const button = `${smallBtn} flex-1 justify-center`
  return (
    <section aria-label="Cookies" className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 px-3">
      <div className="mx-auto max-w-2xl rounded-xl border border-rail bg-stand p-4 shadow-lg">
        <h2 className="text-xl">Can we use cookies to count visitors?</h2>
        <p className="mt-1 text-sm text-dim">Microsoft Clarity shows us how this site is used. Cookies let it count you once instead of on every visit. If you say no, it still records visits, without cookies.</p>
        <div className="mt-3 flex gap-3">
          <button onClick={() => setCookieChoice('no')} className={button}>No</button>
          <button onClick={() => setCookieChoice('yes')} className={button}>Yes, that's fine</button>
        </div>
      </div>
    </section>
  )
}
