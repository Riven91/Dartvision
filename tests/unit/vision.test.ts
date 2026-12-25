import { it, expect } from 'vitest'
import { Detector, type Gray, type Result } from '../../src/vision'
import { steel } from '../../src/geometry'
function frame(darts: number[], light = 0, shift = 0, shape = ''): Gray {
  const w = 256,
    p = new Uint8Array(w * w)
  for (let y = 0; y < w; y++)
    for (let u = 0; u < w; u++) {
      const x = u - shift
      let v = 92 + ((x * 113 + y * 17 + x * y) % 33) + (((x >> 4) + (y >> 4)) % 2) * 34
      if (shape === 'hand' && Math.hypot(x - 140, y - 130) < 43) v = 195
      if (shape === 'shadow' && x < 100) v -= 25
      for (const y0 of darts) {
        if (x >= 85 && x <= 159 && Math.abs(y - y0) <= (shape === 'line' || x < 135 ? 2 : 8)) v = 12
      }
      p[y * w + u] = v + light
    }
  return { w, h: w, p }
}
function scene() {
  const d = new Detector({
    board: steel,
    H: [0.0028, 0, 0.5, 0, 0.0028, 0.5, 0, 0, 1],
    error: 1,
    delay: 260,
    sensitivity: 1,
    debug: true,
  })
  let time = 0
  function feed(f: Gray, n = 15) {
    let r: Result | undefined
    for (let i = 0; i < n; i++) {
      r = d.step(f, (time += 125))
      if (r.proposal || r.removed) break
    }
    return r!
  }
  expect(feed(frame([])).state).toBe('READY')
  return { d, feed }
}
it('Referenz, drei Darts, keine Duplikate, Herausziehen', () => {
  const { feed, d } = scene()
  const darts: number[] = []
  for (const y of [65, 110, 148]) {
    darts.push(y)
    const r = feed(frame(darts))
    expect(r.proposal?.tip.x).toBeCloseTo(85 / 256, 2)
    expect(r.proposal?.tip.y).toBeCloseTo(y / 256, 2)
    expect(feed(frame(darts)).proposal).toBeUndefined()
    d.command(darts.length === 3 ? 'remove' : 'confirm')
    expect(feed(frame(darts)).proposal).toBeUndefined()
  }
  expect(feed(frame([])).removed).toBe(true)
})
it.each([
  [0, 0, ''],
  [8, 0, ''],
  [50, 0, ''],
  [0, 0, 'shadow'],
  [0, 0, 'hand'],
  [0, 1, ''],
  [0, 4, ''],
] as const)('Kein Dart bei Licht %i Versatz %i %s', (l, x, s) => {
  const r = scene().feed(frame([], l, x, s))
  expect(r.proposal).toBeUndefined()
  if (x === 4 || l === 50) expect(r.state).toBe('RECALIBRATION_REQUIRED')
})
it('Gleich breite Enden erfordern Korrektur', () =>
  expect(scene().feed(frame([120], 0, 0, 'line')).state).toBe('UNCERTAIN'))
it('Überlagerung nicht automatisch werten', () => {
  const { feed, d } = scene()
  feed(frame([116]))
  d.command('confirm')
  expect(feed(frame([116, 120])).proposal?.quality ?? 0).toBeLessThan(80)
})
it('Korrektur, verwerfen und Reset zählen keinen alten Dart doppelt', () => {
  const { feed, d } = scene()
  const f = frame([80])
  expect(feed(f).proposal).toBeDefined()
  d.command('discard')
  expect(feed(f).proposal).toBeUndefined()
  d.command('reset')
  expect(feed(f).proposal).toBeUndefined()
  expect(feed(frame([80, 130])).proposal).toBeDefined()
})
it('Verdeckung beim Herausziehen bleibt gesperrt', () => {
  const { feed, d } = scene()
  feed(frame([116]))
  d.command('remove')
  expect(feed(frame([116], 0, 0, 'hand')).proposal).toBeUndefined()
  expect(feed(frame([])).removed).toBe(true)
})
