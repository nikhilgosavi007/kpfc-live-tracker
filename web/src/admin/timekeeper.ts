import { useEffect, useRef } from 'react'
import type { Match } from '../types'
import { elapsedMs } from '../util'

let audio: AudioContext | undefined
/** iPhones only allow sound after a tap, so every tap on the console primes it. */
export const primeAudio = () => {
  audio ??= new AudioContext()
  if (audio.state === 'suspended') void audio.resume()
}
function alarm() {
  navigator.vibrate?.([500, 200, 500, 200, 500])
  if (!audio) return
  for (const i of [0, 1, 2]) {
    const o = audio.createOscillator(), g = audio.createGain(), at = audio.currentTime + i * 0.45
    o.frequency.value = 1050
    g.gain.setValueAtTime(0.5, at)
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.35)
    o.connect(g).connect(audio.destination)
    o.start(at)
    o.stop(at + 0.36)
  }
}

function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | undefined, gone = false
    const get = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const l = await navigator.wakeLock.request('screen')
        if (gone) void l.release()
        else lock = l
      } catch { /* low battery mode refuses */ }
    }
    void get()
    document.addEventListener('visibilitychange', get)
    return () => { gone = true; document.removeEventListener('visibilitychange', get); void lock?.release() }
  }, [on])
}

/** True once the period or break has run out. Sounds the alarm at that moment and keeps the screen on. */
export function useTimeUp(m: Match | undefined, now: number) {
  const c = m?.status === 'live' ? m.clock : undefined
  const over = !!c && (c.phase === 'break' ? now >= Date.parse(c.breakEndsAt!) : c.phase === 'running' && elapsedMs(c, now) >= c.periodMs)
  const was = useRef(over)
  useEffect(() => {
    if (over && !was.current) alarm()
    was.current = over
  }, [over])
  useWakeLock(!!c)
  return over
}
