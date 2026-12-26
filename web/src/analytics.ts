import { useSyncExternalStore } from 'react'
import { isRehearsal } from './api'

const projectId = 'zzbim0bgco'
type Clarity = { (...args: unknown[]): void; q?: unknown[][] }
type Choice = 'yes' | 'no' | undefined
const w = window as Window & { clarity?: Clarity }

// Without cookies Clarity can't recognise a returning visitor and counts them again.
const KEY = 'visit-cookies'
const read = (): Choice => {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'yes' || v === 'no' ? v : undefined
  } catch { return undefined }
}
let choice = read()
const listeners = new Set<() => void>()

const sendChoice = () => w.clarity?.('consentv2', { ad_Storage: 'denied', analytics_Storage: choice === 'yes' ? 'granted' : 'denied' })

export function setCookieChoice(next: 'yes' | 'no') {
  choice = next
  try { localStorage.setItem(KEY, next) } catch { /* private mode: holds until the page closes */ }
  sendChoice()
  listeners.forEach((f) => f())
}

/** The visitor's answer about cookies, or undefined when they haven't been asked yet. */
export const useCookieChoice = () => useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f) } }, () => choice)

/**
 * Starts Microsoft Clarity. Called by the public pages only. Links between them and
 * /admin reload the page, so a running recorder never follows someone in there.
 */
export function startAnalytics() {
  if (isRehearsal || w.clarity || !import.meta.env.PROD || ['localhost', '127.0.0.1'].includes(location.hostname)) return
  const clarity: Clarity = (...args) => { (clarity.q ??= []).push(args) }
  w.clarity = clarity
  if (choice) sendChoice()
  const script = document.createElement('script')
  script.async = true
  script.src = `https://www.clarity.ms/tag/${projectId}`
  document.head.append(script)
}
