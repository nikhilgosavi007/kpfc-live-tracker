import { isRehearsal } from './api'

const projectId = 'zzbim0bgco'
type Clarity = { (...args: unknown[]): void; q?: unknown[][] }

/**
 * Starts Microsoft Clarity. Called by the public pages only. Links between them and
 * /admin reload the page, so a running recorder never follows someone in there.
 */
export function startAnalytics() {
  const w = window as Window & { clarity?: Clarity }
  if (isRehearsal || w.clarity || !import.meta.env.PROD || ['localhost', '127.0.0.1'].includes(location.hostname)) return
  const clarity: Clarity = (...args) => { (clarity.q ??= []).push(args) }
  w.clarity = clarity
  const script = document.createElement('script')
  script.async = true
  script.src = `https://www.clarity.ms/tag/${projectId}`
  document.head.append(script)
}
