import { useSyncExternalStore } from 'react'
import { isRehearsal } from './api'

const projectId = 'zzbim0bgco'
type Clarity = { (...args: unknown[]): void; q?: unknown[][] }
type Choice = 'yes' | 'no' | undefined
const w = window as Window & { clarity?: Clarity }

// Clarity loads only after a yes. Any other visitor isn't counted at all.
const KEY = 'visit-cookies'
const read = (): Choice => {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'yes' || v === 'no' ? v : undefined
  } catch { return undefined }
}
let choice = read()
const listeners = new Set<() => void>()

/** Ends a running recorder and forgets the visitor. The reload leaves nothing of it in the page. */
function stopAnalytics() {
  if (!w.clarity) return
  w.clarity('stop')
  const parts = location.hostname.split('.')
  for (const name of ['_clck', '_clsk']) {
    document.cookie = `${name}=;max-age=0;path=/`
    parts.forEach((_, i) => { document.cookie = `${name}=;max-age=0;path=/;domain=.${parts.slice(i).join('.')}` })
  }
  location.reload()
}

export function setCookieChoice(next: 'yes' | 'no') {
  choice = next
  try { localStorage.setItem(KEY, next) } catch { /* private mode: holds until the page closes */ }
  listeners.forEach((f) => f())
  if (next === 'yes') startAnalytics()
  else stopAnalytics()
}

/** The visitor's answer about cookies, or undefined when they haven't been asked yet. */
export const useCookieChoice = () => useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f) } }, () => choice)

/**
 * Starts Microsoft Clarity, if the visitor agreed. Called by the public pages only. Links between them and
 * /admin reload the page, so a running recorder never follows someone in there.
 */
export function startAnalytics() {
  if (choice !== 'yes' || isRehearsal || w.clarity || !import.meta.env.PROD || ['localhost', '127.0.0.1'].includes(location.hostname)) return
  const clarity: Clarity = (...args) => { (clarity.q ??= []).push(args) }
  w.clarity = clarity
  clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: 'granted' })
  const script = document.createElement('script')
  script.async = true
  script.src = `https://www.clarity.ms/tag/${projectId}`
  document.head.append(script)
}
