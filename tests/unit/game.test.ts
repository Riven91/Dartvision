import { describe, it, expect } from 'vitest'
import {
  checkout,
  defaults,
  replay,
  undo,
  route,
  type Match,
  type Config,
  type Entry,
} from '../../src/game'
function match(items: (string | Partial<Entry>)[], start = 501, p: Partial<Config> = {}): Match {
  return {
    time: 0,
    id: 'a',
    config: { ...defaults, start, ...p },
    events: items.map((e, i) => ({ id: String(i), ...(typeof e === 'string' ? { field: e } : e) })),
  }
}
describe('Spiel', () => {
  it('501 und Undo nach Wechsel', () => {
    const m = match(['T20', 'T20', 'T20'])
    const s = replay(m)
    expect(s.players[0].rest).toBe(321)
    expect(s.current.who).toBe(1)
    expect(s.players[0].stats.max).toBe(1)
    expect(replay(undo(m)).active.rest).toBe(381)
    expect(replay(JSON.parse(JSON.stringify(m)))).toEqual(s)
  })
  it('Double In', () =>
    expect(replay(match(['T20', 'D5'], 301, { doubleIn: true })).active.rest).toBe(291))
  it('Double In nach Bust in der ersten Aufnahme erneut erforderlich', () => {
    const m = match(['D10', 'T20'], 40, { doubleIn: true })
    expect(replay(undo(m)).active.open).toBe(true)
    const s = replay(match(['D10', 'T20', { end: true }, 'S20'], 40, { doubleIn: true }))
    expect(s.active.open).toBe(false)
    expect(s.active.rest).toBe(40)
    expect(s.active.stats.points).toBe(0)
  })
  it('Double In nach Bust durch Summeneingabe erneut erforderlich', () => {
    const s = replay(match([{ total: 80, count: 2 }], 40, { doubleIn: true }))
    expect(s.previous?.bust).toBe(true)
    expect(s.players[0].open).toBe(false)
    expect(s.players[0].rest).toBe(40)
  })
  it('Double In aus einer früheren Aufnahme bleibt nach Bust erhalten', () => {
    const s = replay(match(['D5', { end: true }, 'T20', 'S20'], 40, { doubleIn: true, names: ['A'] }))
    expect(s.previous?.bust).toBe(true)
    expect(s.active.open).toBe(true)
    expect(s.active.rest).toBe(10)
  })
  it.each([
    ['Double', 'D20', 40],
    ['Double', 'Bull', 50],
    ['Master', 'T19', 57],
    ['Straight', 'S1', 1],
  ] as const)('%s Out mit erstem Dart %s', (out, f, r) => {
    const m = match([f], r, { out })
    expect(replay(m).winner).toBe(0)
    expect(replay(undo(m)).winner).toBe(-1)
  })
  it.each(['S19', 'S20', 'T20'])('Bust %s', (f) => {
    const m = match(['S10', f], 30)
    expect(replay(m).players[0].rest).toBe(30)
    expect(replay(m).previous?.bust).toBe(true)
    expect(replay(undo(m)).active.rest).toBe(20)
  })
  it('Master Out Rest 1', () =>
    expect(replay(match(['S9'], 10, { out: 'Master' })).previous?.bust).toBe(true))
  it('Legwechsel und Undo', () => {
    const m = match(['D16'], 32, { legs: 2 })
    expect(replay(m).leg).toBe(2)
    expect(replay(m).current.who).toBe(1)
    expect(replay(undo(m)).leg).toBe(1)
  })
  it('Frühes Ende', () => expect(replay(match(['D8', { end: true }])).current.who).toBe(1))
  it('Summen und doppelte ID', () => {
    const m = match([{ total: 100, count: 2, last: 'D20' }], 100)
    expect(replay(m).winner).toBe(0)
    expect(replay(m).players[0].stats.success).toBe(0)
    expect(replay(match(['S20', { id: '0', field: 'T20' }])).active.rest).toBe(481)
    expect(route(179, 3, defaults, true, false)).toBeNull()
  })
})
it.each([
  [170, 'T20 T20 Bull'],
  [167, 'T20 T19 Bull'],
  [164, 'T20 T18 Bull'],
  [100, 'T20 D20'],
  [80, 'T20 D10'],
  [40, 'D20'],
  [32, 'D16'],
  [2, 'D1'],
] as const)('Checkout %i', (r, path) => expect(checkout(r, 3, defaults)?.join(' ')).toBe(path))
it.each([169, 168, 166, 165, 163, 162, 159])('Kein Checkout %i', (r) =>
  expect(checkout(r, 3, defaults)).toBeNull(),
)
it('Full Bull öffnet und beendet als Doppel', () => {
  const s = replay(match(['25'], 50, { doubleIn: true, full: true }))
  expect(s.winner).toBe(0)
  expect(s.players[0].stats.highOut).toBe(50)
})
it('Rest eins bei Straight Out ist erlaubt', () => {
  expect(replay(match(['S20'], 21, { out: 'Straight' })).active.rest).toBe(1)
})
it('Erreichbare Summen mit drei Darts exakt', () => {
  const values = new Set([0, 25, 50])
  for (let i = 1; i <= 20; i++) for (let m = 1; m <= 3; m++) values.add(i * m)
  const reachable = new Set<number>()
  for (const a of values) for (const b of values) for (const c of values) reachable.add(a + b + c)
  for (let total = 0; total <= 180; total++)
    expect(!!route(total, 3, defaults, true, false)).toBe(reachable.has(total))
})
it('Trainingspunkte und acht Spieler', () => {
  const names = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']
  const s = replay(match(['T20', 'D1', '0', ...Array(7).fill({ end: true })], 0, { names }))
  expect(s.active.rest).toBe(62)
  expect(s.active.name).toBe('A')
})
it('Keine Summe ohne bestätigtes Abschlussfeld', () => {
  expect(replay(match([{ total: 40, count: 1 }], 40)).active.rest).toBe(40)
})
