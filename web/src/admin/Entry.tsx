import { useEffect, useRef, useState } from 'react'
import { useData } from '../api'
import type { CardReason, GoalType, Match, MatchEvent, Team } from '../types'
import { Card } from '../ui'
import { cardReasons, goalTypes } from '../util'
import { btn, field, primary, Sheet, useKit } from './kit'

const LINGER = 4000

// randomUUID only exists on https and localhost.
const newId = () => crypto.randomUUID?.() ?? '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16))

function PlayerPicker({ m, team, onPick }: { m: Match; team: Team; onPick: (id: number) => Promise<void> }) {
  const { act, busy } = useKit()
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [picked, setPicked] = useState<number>()
  const choose = async (id: number) => {
    setPicked(id)
    await onPick(id)
    setPicked(undefined)
  }
  const booked = (id: number) => m.events.some((e) => e.playerId === id && e.cardColor === 'yellow')
  const add = async () => {
    const p = await act<{ id: number }>('POST', `/admin/teams/${team.id}/players`, { name })
    if (p) await onPick(p.id)
  }
  if (adding) {
    return (
      <form onSubmit={(e) => { e.preventDefault(); void add() }} className="space-y-3">
        <label className="block"><span className="mb-1 block text-dim">Player's name</span><input autoFocus required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} className={field} /></label>
        <div className="flex gap-3"><button type="button" onClick={() => setAdding(false)} className={`${btn} flex-1`}>Back</button><button disabled={busy} className={`${primary} flex-1`}>Add and save</button></div>
      </form>
    )
  }
  const tile = 'min-h-16 rounded-lg border border-rail px-3 text-left text-lg leading-tight font-semibold transition-colors duration-100 active:bg-pitch active:text-on-pitch'
  const fill = (id: number) => (picked === id ? 'bg-pitch text-on-pitch' : 'bg-night')
  return (
    <div className="grid grid-cols-2 gap-2.5">
      {team.players.map((p) => {
        const note = m.sentOff.includes(p.id) ? 'sent off' : m.suspended.includes(p.id) ? 'suspended' : ''
        return (
          <button key={p.id} disabled={busy} onClick={() => void choose(p.id)} className={`${tile} ${fill(p.id)}`}>
            {p.name} {booked(p.id) && <Card color="yellow" />}
            {(p.isCaptain || note) && <span className={`block text-sm font-normal ${note ? 'text-card-red' : 'text-dim'}`}>{note || 'captain'}</span>}
          </button>
        )
      })}
      <button disabled={busy} onClick={() => void choose(0)} className={`${tile} ${fill(0)} border-dashed`}>Unknown player</button>
      <button disabled={busy} onClick={() => setAdding(true)} className={`${tile} bg-night border-dashed`}>Add player</button>
    </div>
  )
}

function Chips<T extends string | number>({ label, options, value, onChange }: { label: string; options: [T, string][]; value?: T; onChange: (v: T | undefined) => void }) {
  return (
    <fieldset className="mt-4">
      <legend className="mb-1.5 text-dim">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(([v, text]) => (
          <button key={v} aria-pressed={value === v} onClick={() => onChange(value === v ? undefined : v)} className={`min-h-11 rounded-full border px-4 font-semibold ${value === v ? 'border-pitch bg-pitch text-on-pitch' : 'border-rail bg-night'}`}>{text}</button>
        ))}
      </div>
    </fieldset>
  )
}

/** Tap a player and it is saved. Optional details stay up briefly, then close. */
export function EntrySheet({ m, team, kind, tappedAt, onClose }: { m: Match; team: Team; kind: 'goal' | 'card'; tappedAt: number; onClose: () => void }) {
  const { s, player } = useData()
  const { act, undo } = useKit()
  const [own, setOwn] = useState(false)
  const [color, setColor] = useState<'yellow' | 'red'>()
  const [saved, setSaved] = useState<{ id: string; playerId: number }>()
  const [touched, setTouched] = useState(0)
  const [type, setType] = useState<GoalType>()
  const [assist, setAssist] = useState<number>()
  const [reason, setReason] = useState<CardReason>()
  const eventId = useRef(newId())
  const opponents = s.teams.find((t) => t.id !== team.id && (t.id === m.home.teamId || t.id === m.away.teamId))!
  const latest = s.teams.find((t) => t.id === team.id)!
  const label = kind === 'goal' ? 'Goal saved' : 'Card saved'

  const closed = useRef(false)
  const close = () => {
    if (closed.current) return // still sliding away
    closed.current = true
    if (saved) undo(label, saved.id)
    onClose()
  }
  const closeRef = useRef(close)
  closeRef.current = close
  useEffect(() => {
    if (!saved) return
    const t = setTimeout(() => closeRef.current(), LINGER)
    return () => clearTimeout(t)
  }, [saved, touched])

  const pick = async (playerId: number) => {
    const ok = await act('POST', `/admin/matches/${m.id}/events`, {
      id: eventId.current, kind, teamId: team.id, playerId, agoMs: Date.now() - tappedAt,
      ...(kind === 'goal' ? (own ? { goalType: 'own_goal' } : {}) : { cardColor: color }),
    })
    if (ok) {
      navigator.vibrate?.(40)
      setSaved({ id: eventId.current, playerId })
    }
  }
  const detail = (body: object) => {
    setTouched((n) => n + 1)
    void act('PATCH', `/admin/events/${saved!.id}`, body)
  }

  if (saved) {
    const second = kind === 'card' && saved.playerId > 0 && m.events.filter((e) => e.playerId === saved.playerId && e.cardColor === 'yellow').length >= 2
    const off = color === 'red' || second
    return (
      <Sheet title={`${label}: ${player(saved.playerId)?.name ?? 'Unknown player'}`} onClose={close}>
        {off && saved.playerId > 0 && <p className="font-semibold text-card-red">{second ? 'Second yellow. ' : ''}Sent off, and suspended for the team's next match.</p>}
        {kind === 'goal' && !own && (
          <>
            <Chips label="How was it scored? Optional" options={(['open_play', 'corner', 'penalty'] as GoalType[]).map((t) => [t, goalTypes[t]])} value={type} onChange={(v) => { setType(v); detail({ goalType: v ?? '' }) }} />
            <Chips label="Assist. Optional" options={latest.players.filter((p) => p.id !== saved.playerId).map((p) => [p.id, p.name])} value={assist} onChange={(v) => { setAssist(v); detail({ assistId: v ?? 0 }) }} />
          </>
        )}
        {kind === 'card' && <Chips label="Reason. Optional" options={Object.entries(cardReasons) as [CardReason, string][]} value={reason} onChange={(v) => { setReason(v); detail({ cardReason: v ?? '' }) }} />}
        <button onClick={close} className={`${primary} relative mt-6 overflow-hidden`}>
          Done
          <span key={touched} className="drain absolute inset-x-0 bottom-0 h-1.5 bg-on-pitch/50" style={{ animationDuration: `${LINGER}ms` }} />
        </button>
      </Sheet>
    )
  }

  return (
    <Sheet title={kind === 'goal' ? `Goal for ${team.name}` : `Card for ${team.name}`} onClose={close}>
      {kind === 'card' && (
        <div className="mb-4 grid grid-cols-2 gap-3">
          {(['yellow', 'red'] as const).map((c) => (
            <button key={c} aria-pressed={color === c} onClick={() => setColor(c)} className={`min-h-16 rounded-lg font-display text-2xl font-bold ${c === 'red' ? 'bg-[#c4202a] text-white' : 'bg-[#ffd23b] text-[#0b1636]'} ${color === c ? 'ring-4 ring-chalk' : color ? 'opacity-40' : ''}`}>{c === 'red' ? 'Red' : 'Yellow'}</button>
          ))}
        </div>
      )}
      {kind === 'card' && !color ? <p className="pb-2 text-dim">Choose the colour, then the player.</p> : (
        <>
          <p className="mb-3 text-dim">{own ? `Which ${opponents.name} player put it in their own net?` : 'Tap the player to save.'}</p>
          <PlayerPicker m={m} team={own ? opponents : latest} onPick={pick} />
        </>
      )}
      {kind === 'goal' && <button onClick={() => setOwn(!own)} className={`${btn} mt-4 w-full`}>{own ? 'Not an own goal' : `Own goal by ${opponents.name}`}</button>}
    </Sheet>
  )
}

export function EditSheet({ m, event: e, onClose }: { m: Match; event: MatchEvent; onClose: () => void }) {
  const { s, team } = useData()
  const { act, busy } = useKit()
  const own = e.goalType === 'own_goal'
  const side = own ? s.teams.find((t) => t.id !== e.teamId && (t.id === m.home.teamId || t.id === m.away.teamId))! : team(e.teamId)!
  const start = Number.parseInt(e.minute)
  const [f, setF] = useState({ playerId: e.playerId ?? 0, assistId: e.assistId ?? 0, goalType: e.goalType ?? '', cardColor: e.cardColor ?? '', cardReason: e.cardReason ?? '', minute: start })
  const [sure, setSure] = useState(false)
  const last = (m.clock.periodMs / 60000) * m.clock.periods
  const save = async () => {
    const body = {
      playerId: f.playerId,
      ...(e.kind === 'goal' ? { assistId: f.assistId, goalType: f.goalType } : { cardColor: f.cardColor, cardReason: f.cardReason }),
      ...(f.minute !== start ? { minute: f.minute } : {}),
    }
    if (await act('PATCH', `/admin/events/${e.id}`, body)) onClose()
  }
  const select = (label: string, value: string | number, set: (v: string) => void, options: [string | number, string][]) => (
    <label className="block"><span className="mb-1 block text-dim">{label}</span>
      <select value={value} onChange={(x) => set(x.target.value)} className={field}>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
    </label>
  )
  return (
    <Sheet title={`Edit ${own ? 'own goal' : e.kind}`} onClose={onClose}>
      <div className="space-y-4">
        {select('Player', f.playerId, (v) => setF({ ...f, playerId: +v, assistId: f.assistId === +v ? 0 : f.assistId }), [[0, 'Unknown player'], ...side.players.map((p): [number, string] => [p.id, p.name])])}
        {e.kind === 'goal' && !own && select('Assist', f.assistId, (v) => setF({ ...f, assistId: +v }), [[0, 'None'], ...side.players.filter((p) => p.id !== f.playerId).map((p): [number, string] => [p.id, p.name])])}
        {e.kind === 'goal' && !own && select('How it was scored', f.goalType, (v) => setF({ ...f, goalType: v as GoalType }), [['', 'Not recorded'], ['open_play', 'Open play'], ['corner', 'Corner'], ['penalty', 'Penalty']])}
        {e.kind === 'card' && select('Colour', f.cardColor, (v) => setF({ ...f, cardColor: v as 'red' }), [['yellow', 'Yellow'], ['red', 'Red']])}
        {e.kind === 'card' && select('Reason', f.cardReason, (v) => setF({ ...f, cardReason: v as CardReason }), [['', 'Not recorded'], ...Object.entries(cardReasons)])}
        {select('Minute', f.minute, (v) => setF({ ...f, minute: +v }), Array.from({ length: last }, (_, i): [number, string] => [i + 1, i + 1 === start ? e.minute : `${i + 1}'`]))}
      </div>
      <button disabled={busy} onClick={() => void save()} className={`${primary} mt-6`}>Save changes</button>
      <button disabled={busy} onClick={async () => { if (!sure) setSure(true); else if (await act('DELETE', `/admin/events/${e.id}`)) onClose() }}
        className={`mt-3 min-h-14 w-full rounded-lg border border-card-red font-display text-xl font-semibold ${sure ? 'bg-[#c4202a] text-white' : 'text-card-red'}`}>{sure ? `Yes, delete this ${e.kind}` : `Delete ${e.kind}`}</button>
    </Sheet>
  )
}
