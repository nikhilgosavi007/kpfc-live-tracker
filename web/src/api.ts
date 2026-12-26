import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, useContext } from 'react'
import { useLocation } from 'react-router'
import type { Match, Player, Snapshot, Team } from './types'

/** /rehearsal/... shows the hidden rehearsal tournament (needs an organiser login). */
export const isRehearsal = /^\/rehearsal(\/|$)/.test(location.pathname)
export const slug = isRehearsal ? 'rehearsal' : 'kpfc-2026'

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

export async function call<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch('/api' + path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    })
  } catch {
    throw new ApiError(0, 'No connection to the server')
  }
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new ApiError(res.status, data?.error ?? `Server error (${res.status})`)
  return data as T
}

const cacheKey = 'snapshot:' + slug

/** Guards against a missing list, also in copies saved by an older version. */
function tidy(s: Snapshot): Snapshot {
  for (const m of s.matches) {
    m.clock.extraMs ??= []
    m.events ??= []
    m.sentOff ??= []
    m.suspended ??= []
  }
  return s
}

async function fetchSnapshot(): Promise<Snapshot> {
  const sent = Date.now()
  const s = tidy(await call<Snapshot>('GET', '/t/' + slug))
  s.offset = Date.parse(s.serverNow) - (sent + Date.now()) / 2
  try { localStorage.setItem(cacheKey, JSON.stringify({ at: Date.now(), s })) } catch { /* private mode */ }
  return s
}

function cached(): { at: number; s: Snapshot } | undefined {
  try {
    const c = JSON.parse(localStorage.getItem(cacheKey) ?? 'null')
    return c ? { at: c.at, s: tidy(c.s) } : undefined
  } catch { return undefined }
}
const saved = isRehearsal ? undefined : cached()

export function useSnapshotQuery() {
  return useQuery({
    queryKey: ['snapshot'],
    queryFn: fetchSnapshot,
    initialData: saved?.s,
    initialDataUpdatedAt: saved?.at,
    staleTime: 2_000,
    retry: 1,
    refetchInterval: (q) => {
      const busy = q.state.data?.matches.some((m) => m.status === 'live' || m.status === 'ended')
      return busy || q.state.status === 'error' ? 5_000 : 30_000
    },
  })
}

export const SnapshotContext = createContext<Snapshot | null>(null)

export function useData() {
  const s = useContext(SnapshotContext)
  if (!s) throw new Error('snapshot missing')
  const team = (id?: number): Team | undefined => s.teams.find((t) => t.id === id)
  const player = (id?: number): Player | undefined => s.teams.flatMap((t) => t.players).find((p) => p.id === id)
  return { s, team, player }
}

/** Link prefix: pages shared with the organiser area keep the organiser inside it. */
export const useBase = () => (/^\/admin(\/|$)/.test(useLocation().pathname) ? '/admin' : '')

export function useRefresh() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: ['snapshot'] })
}

export function currentMatch(s: Snapshot): Match | undefined {
  return s.matches.find((m) => m.status === 'live') ?? s.matches.find((m) => m.status === 'ended')
}
export const upcoming = (s: Snapshot) => s.matches.filter((m) => m.status === 'scheduled')
