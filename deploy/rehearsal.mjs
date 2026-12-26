// Plays all 15 matches of the hidden rehearsal tournament through the API and
// checks the results. Usage:
//   BASE=http://localhost:8080 ADMIN_USERNAME=... ADMIN_PASSWORD=... node rehearsal.mjs
// Run `server reset-rehearsal` first if it has been played before.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

const base = process.env.BASE ?? 'http://localhost:8080'
let cookie = ''
async function call(method, path, body, want = 200) {
  const r = await fetch(base + '/api' + path, {
    method,
    headers: { 'Content-Type': 'application/json', cookie },
    body: body && JSON.stringify(body),
  })
  const text = await r.text()
  assert.equal(r.status, want, `${method} ${path}: ${r.status} ${text}`)
  if (path === '/admin/login') cookie = r.headers.get('set-cookie')?.split(';')[0] ?? ''
  return text ? JSON.parse(text) : null
}
// The pages expect every list to be a list, so a null anywhere is a bug.
function noNulls(v, path = 'snapshot') {
  assert.notEqual(v, null, `${path} is null`)
  if (typeof v === 'object') for (const [k, x] of Object.entries(v)) noNulls(x, `${path}.${k}`)
}
const snap = async () => {
  const s = await call('GET', '/t/rehearsal')
  noNulls(s)
  return s
}
const clock = (m, action, want) => call('POST', `/admin/matches/${m.id}/clock`, { action }, want)
const add = (m, e, want) => call('POST', `/admin/matches/${m.id}/events`, { id: randomUUID(), ...e }, want)

await call('GET', '/t/rehearsal', null, 404) // hidden from the public
await call('POST', '/admin/matches/1/clock', { action: 'start' }, 401)
await call('POST', '/admin/login', { username: process.env.ADMIN_USERNAME, password: 'wrong' }, 401)
await call('POST', '/admin/login', { username: process.env.ADMIN_USERNAME, password: process.env.ADMIN_PASSWORD })

let s = await snap()
assert.equal(s.matches.length, 15)
assert.ok(s.matches.every((m) => m.status === 'scheduled'), 'reset the rehearsal first')
const team = Object.fromEntries(s.teams.map((t) => [t.code, t]))
const byId = (id) => s.teams.find((t) => t.id === id)
const match = (n) => s.matches[n - 1]
await clock(match(13), 'start', 409) // teams not known yet

async function play(n, home, away, during) {
  s = await snap()
  const m = match(n)
  const H = byId(m.home.teamId), A = byId(m.away.teamId)
  await clock(m, 'start')
  await clock(m, 'start', 409)
  await snap()
  for (let i = 0; i < home; i++) await add(m, { kind: 'goal', teamId: H.id, playerId: H.players[i % 7].id, assistId: H.players[(i + 1) % 7].id })
  await clock(m, 'stop')
  await clock(m, 'start')
  if (m.clock.periods === 2) {
    await clock(m, 'end_period')
    await snap()
    await clock(m, 'start')
    await snap()
  }
  for (let i = 0; i < away; i++) await add(m, { kind: 'goal', teamId: A.id, playerId: A.players[i % 7].id, goalType: 'corner' })
  if (during) await during(m, H, A)
  await call('POST', `/admin/matches/${m.id}/confirm`, {}, 409)
  await clock(m, 'end_period')
  const over = (await snap()).matches[n - 1]
  assert.equal(over.status, over.needsShootout ? 'ended' : 'confirmed', 'ending a match makes it final')
  return m
}
const confirm = (m) => call('POST', `/admin/matches/${m.id}/confirm`, {})

const scores = [[2, 1], [0, 0], [1, 0], [3, 1], [1, 1], [2, 0], [0, 2], [1, 1], [0, 1], [2, 0], [0, 1], [1, 3]]
for (const [i, [h, a]] of scores.entries()) {
  const m = await play(i + 1, h, a, i === 0 && (async (m, H, A) => {
    const id = randomUUID()
    await add(m, { id, kind: 'goal', teamId: H.id, playerId: 0 })
    await add(m, { id, kind: 'goal', teamId: H.id, playerId: 0 }) // double tap
    assert.equal((await snap()).matches[0].homeScore, 3)
    await call('PATCH', `/admin/events/${id}`, { playerId: H.players[2].id, minute: 4 })
    assert.equal((await snap()).matches[0].events.find((e) => e.id === id).minute, "4'")
    await call('DELETE', `/admin/events/${id}`)
    await add(m, { kind: 'goal', teamId: H.id, playerId: A.players[0].id }, 400) // wrong team
    for (const _ of [1, 2]) await add(m, { kind: 'card', teamId: A.id, playerId: A.players[3].id, cardColor: 'yellow' })
    s = await snap()
    await clock(match(2), 'start', 409) // one ground, one live match
    assert.deepEqual(match(4).suspended, [A.players[3].id])
    assert.ok(s.standings.some((r) => r.live) && s.rounds[0].every((r) => r.played === 0))
  }))
  await confirm(m)
}

s = await snap()
assert.ok(s.leagueComplete)
const want = Object.fromEntries(s.teams.map((t) => [t.id, { p: 0, gd: 0 }]))
scores.forEach(([h, a], i) => {
  const H = want[match(i + 1).home.teamId], A = want[match(i + 1).away.teamId]
  H.gd += h - a; A.gd += a - h
  H.p += h > a ? 3 : h === a ? 1 : 0; A.p += a > h ? 3 : h === a ? 1 : 0
})
for (const r of s.standings) assert.deepEqual([r.played, r.points, r.gd], [6, want[r.teamId].p, want[r.teamId].gd])
console.table(s.standings.map((r) => ({ team: byId(r.teamId).name, pts: r.points, gd: r.gd, form: r.form.join('') })))

const [first, second, third] = s.standings.map((r) => r.teamId)
assert.deepEqual([match(13).home.teamId, match(13).away.teamId, match(14).away.teamId], [first, second, third])

const sf1 = await play(13, 1, 1)
await call('POST', `/admin/matches/${sf1.id}/confirm`, {}, 409) // needs a shootout
await call('POST', `/admin/matches/${sf1.id}/shootout`, { home: 2, away: 2 }, 400)
await call('POST', `/admin/matches/${sf1.id}/shootout`, { home: 2, away: 3 })
s = await snap()
assert.equal(match(14).home.teamId, first)
assert.equal(match(15).home.teamId, second)

await confirm(await play(14, 0, 2))
s = await snap()
assert.equal(match(15).away.teamId, third)

await call('POST', `/admin/matches/${match(1).id}/reopen`, { reason: '' }, 400)
await call('POST', `/admin/matches/${match(1).id}/reopen`, { reason: 'wrong scorer' })
await confirm(match(1))

await confirm(await play(15, 2, 1))
s = await snap()
assert.equal(match(15).winnerId, second)
assert.ok(s.matches.every((m) => m.status === 'confirmed'))
const csv = await fetch(base + '/api/admin/t/rehearsal/export.csv', { headers: { cookie } })
assert.equal(csv.status, 200)
const real = await call('GET', '/t/kpfc-2026')
assert.ok(real.matches.every((m) => m.status === 'scheduled' || process.env.ALLOW_STARTED), 'real tournament untouched')
assert.ok(!/\d{10}/.test(JSON.stringify(real.teams)), 'no phone numbers')
console.log(`Champions: ${byId(second).name}. All rehearsal checks passed.`)
