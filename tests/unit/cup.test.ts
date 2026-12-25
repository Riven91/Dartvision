import { it, expect } from 'vitest'
import { create, person, validate } from '../../src/cup/model'
import { plan } from '../../src/cup/engine'
import { replay, defaults } from '../../src/game'
it('1.116 vollständige Turniere', () => {
  let seed = 123456
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  let count = 0
  for (let n = 2; n <= 32; n++)
    for (const mode of [0, 1, 2, 2, 3, 4])
      for (let run = 0; run < 6; run++) {
        const t = create()
        t.mode = mode
        t.back = mode === 2 && count % 12 >= 6
        t.rounds = Math.min(5, n - 1 + (n % 2))
        t.groups = Math.min(8, n)
        t.q = Math.min(2, Math.floor(n / t.groups))
        t.players = Array.from({ length: n }, (_, i) => ({ ...person(String(i)), id: 'p' + i }))
        if (run % 2) t.players.reverse()
        if (validate(t)) throw Error(validate(t))
        let p = plan(t)
        const loss = new Map<string, number>()
        for (let k = 0; !p.winner; k++) {
          if (k > 100 || !p.ready.length) throw Error('Blockade ' + [n, mode, k])
          for (const f of p.ready) {
            const { a, b, id } = f
            if (a === b || t.scores[id]) throw Error('Doppelt')
            const w = rand() < 0.5 ? a : b,
              loser = w === a ? b : a
            loss.set(loser, (loss.get(loser) || 0) + 1)
            t.scores[id] = { a, b, w, s: [0, 0], l: w === a ? [1, 0] : [0, 1], ms: 1 }
          }
          p = plan(t)
        }
        const total = Object.keys(t.scores).length
        if (new Set(p.ranking).size !== n || p.ranking.length !== n || p.ready.length)
          throw Error('Rang ' + [n, mode])
        if (mode === 0 && total !== n - 1) throw Error('KO')
        if (
          mode === 1 &&
          (total < 2 * n - 2 ||
            total > 2 * n - 1 ||
            t.players.some((x) => x.id !== p.winner && loss.get(x.id) !== 2))
        )
          throw Error('Doppel KO ' + n)
        if (
          mode === 2 &&
          p.list.filter((f) => !f.bye && !f.id.includes('tie')).length !==
            n * (n - 1) * (t.back ? 1 : 0.5)
        )
          throw Error('Liga')
        if (n === 32 && mode === 3) expect(p.list.filter((f) => !f.id.includes('tie'))).toHaveLength(63)
        count++
      }
  expect(count).toBe(1116)
}, 120000)
it('Master In, wechselnder Anwurf und Sets', () => {
  const state = replay({
    config: { ...defaults, start: 60, doubleIn: true, master: true, out: 'Master', sets: 2, first: 1 },
    events: ['T20', 'T20', 'T20'].map((field, i) => ({ field, id: String(i) })),
    id: 'x',
    time: 0,
  })
  expect(state.winner).toBe(1)
  expect(state.players[1].stats.sets).toBe(2)
})
import { begin, score, check, revise, imported } from '../../src/cup/state'
import { rotation } from '../../src/cup/schedule'
function sample(n = 4) {
  const t = create()
  t.status = 'Läuft'
  t.started = 1
  t.players = Array.from({ length: n }, (_, i) => person('Name ' + i))
  t.rules[0].start = 40
  return t
}
it('Start ist exklusiv, Ergebnis idempotent, Wiederherstellung und Folgewirkungen', () => {
  let t = sample()
  while (!plan(t).winner) {
    const f = plan(t).ready[0]
    t = begin(t, f, 0, false, 2, f.id)
    expect(begin(t, f, 0, false, 2, f.id)).toBe(t)
    const m = { ...t.active!.game, events: [{ field: 'D20', id: '1' }] }
    t = score(t, m, 3)
    expect(score(t, m, 4)).toBe(t)
    expect(check(JSON.parse(JSON.stringify(t)))).toEqual(t)
  }
  expect(imported(JSON.stringify(t)).id).not.toBe(t.id)
  const { next, affected } = revise(t, 'W0-0')
  expect(affected).toEqual(['W1-0'])
  expect(Object.keys(next.scores)).toEqual(['W0-1'])
  expect(() => imported(JSON.stringify({ ...t, version: 2 }))).toThrow()
})
it('Liga jede Paarung einmal, Hin- und Rückspiel', () => {
  for (let n = 2; n <= 32; n++) {
    const a = rotation(
      sample(n).players.map((x) => x.id),
      true,
    )
      .flat()
      .filter((x) => x.every(Boolean))
    expect(new Set(a.map((x) => x.join())).size).toBe(n * (n - 1))
  }
})
it('Gruppen kreuzen, nur berechtigte Spieler', () => {
  for (let n = 4; n <= 32; n++)
    for (let groups = 2; groups <= Math.min(8, n); groups++)
      for (let q = 1; q <= Math.floor(n / groups); q++) {
        const t = sample(n)
        Object.assign(t, { mode: 3, groups, q })
        let p = plan(t)
        while (p.ready.some((f) => f.id.startsWith('G'))) {
          for (const { a, b, id } of p.ready) t.scores[id] = { a, b, w: a, s: [0, 0], l: [1, 0], ms: 0 }
          p = plan(t)
        }
        const group = (id: string) =>
          p.tables.findIndex((g) => g.rows.slice(0, q).some((x) => x.id === id))
        for (const f of p.ready)
          if (group(f.a) < 0 || group(f.b) < 0 || group(f.a) === group(f.b))
            throw Error('Gruppenkollision ' + [n, groups, q])
      }
}, 20000)
it('Zwei Vorsprung, begrenztes Entscheidungsleg und Statistik', () => {
  const r = replay({
    config: { ...defaults, legs: 2, lead: true, cap: 3, start: 40 },
    events: Array.from({ length: 5 }, (_, i) => ({ id: String(i), field: 'D20' })),
    id: 'a',
    time: 0,
  })
  expect(r.winner).toBe(0)
  expect(r.players[0].stats.fastest).toBe(1)
  expect(r.players[0].stats.firstPoints).toBe(120)
  expect(new Set(r.legs.map((l) => l.id)).size).toBe(5)
})
it('Gleichstand erfordert Entscheidung, kein Einfluss auf die Ligapunkte', () => {
  const t = sample(3)
  t.mode = 2
  for (const f of plan(t).ready) {
    const i = t.players.findIndex((x) => x.id === f.a)
    t.scores[f.id] = {
      a: f.a,
      b: f.b,
      w: t.players[(i + 1) % 3].id === f.b ? f.a : f.b,
      s: [0, 0],
      l: [0, 0],
      ms: 0,
    }
  }
  const p = plan(t)
  expect(p.ready[0].label).toContain('Entscheidung')
  expect(p.tables[0].rows.map((x) => x.pts)).toEqual([2, 2, 2])
})
it('Schweiz fairer Freiloswechsel und Buchholz', () => {
  const t = sample(9)
  t.mode = 4
  t.rounds = 5
  let p = plan(t)
  while (p.ready.length) {
    for (const f of p.ready) t.scores[f.id] = { a: f.a, b: f.b, w: f.a, l: [1, 0], s: [0, 0], ms: 0 }
    p = plan(t)
  }
  expect(new Set(p.list.filter((f) => f.bye).map((f) => f.a)).size).toBe(5)
  for (const x of p.tables[0].rows) {
    expect(new Set(x.opponents).size).toBe(x.opponents.length)
    expect(x.bh).toBe(
      p.tables[0].rows.filter((y) => x.opponents.includes(y.id)).reduce((n, r) => n + r.pts, 0),
    )
  }
})
it('Doppel-K.-o. mit und ohne Reset', () => {
  for (const reset of [true, false]) {
    const t = sample(32)
    t.mode = 1
    t.reset = reset
    let p = plan(t)
    while (p.ready.length) {
      for (const f of p.ready)
        t.scores[f.id] = { a: f.a, b: f.b, w: f.id === 'grand' ? f.b : f.a, l: [1, 0], s: [0, 0], ms: 0 }
      p = plan(t)
    }
    expect(Object.keys(t.scores)).toHaveLength(reset ? 63 : 62)
  }
})
it('Ungültige Regeln, IDs und beschädigte Turnierstände', () => {
  const t = sample()
  t.mode = 3
  t.q = 3
  expect(validate(t)).toBeTruthy()
  t.q = 2
  t.rules[0].kind = 'Best of Legs'
  t.rules[0].count = 2
  expect(validate(t)).toBeTruthy()
  t.rules[0].count = 3
  t.players[0].id = t.players[1].id
  expect(() => check(t)).toThrow()
})
