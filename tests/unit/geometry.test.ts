import { expect, it } from 'vitest'
import { hit, steel, order, polar } from '../../src/geometry'
import { calibrate, reference, inverse, map, solve } from '../../src/calibration'
it.each(order)('Alle Ringe und Grenzen von %i', (n) => {
  const angle = order.indexOf(n) * 18
  for (const [i, r] of [60, 103, 140, 165].entries())
    expect(hit(polar(angle, r)).field).toBe(['S', 'T', 'S', 'D'][i] + n)
  expect(hit(polar(angle + 9.001, 60)).field).toBe('S' + order[(order.indexOf(n) + 1) % 20])
  expect(hit(polar(angle + 8.999, 60)).field).toBe('S' + n)
  expect(hit(polar(angle + 9, 60)).distance).toBeCloseTo(0)
})
it('Ringübergänge und Bulls', () => {
  const zones = ['Bull', '25', 'S20', 'T20', 'S20', 'D20', '0']
  steel.r.forEach((r, i) => {
    expect(hit(polar(0, r - 0.001)).field).toBe(zones[i])
    expect(hit(polar(0, r + 0.001)).field).toBe(zones[i + 1])
    expect(hit(polar(0, r)).ring).toBeCloseTo(0)
  })
})
it('Rotation und Projektivität', () => {
  const h = [0.0015, -0.001, 0.5, 0.001, 0.0017, 0.46, 0.0005, 0.00027, 1]
  const src = Array.from({ length: 9 }, (_, i) => reference(i, steel).target)
  const points = src.map((p) => map(h, p))
  const fit = calibrate(points, steel, 'a')
  expect(fit.error).toBeCloseTo(0)
  for (const p of src) {
    const q = map(inverse(fit.h), map(solve(src, points), p))
    expect(q.x).toBeCloseTo(p.x, 6)
    expect(q.y).toBeCloseTo(p.y, 6)
  }
  ;[points[0], points[1]] = [points[1], points[0]]
  expect(() => calibrate(points, steel, 'a')).toThrow()
})
it('Eigene Ringradien', () => {
  const custom = { ...steel, r: [8, 18, 102, 115, 175, 185] }
  expect(hit(polar(0, 110), custom).field).toBe('T20')
  expect(hit(polar(180, 178), custom).field).toBe('D3')
})
it('Falscher Kontrollpunkt', () => {
  const h = [0.002, 0, 0.5, 0, 0.002, 0.5, 0, 0, 1]
  const p = Array.from({ length: 5 }, (_, i) => map(h, reference(i, steel).target))
  p[4].x += 0.05
  expect(() => calibrate(p, steel, 'a')).toThrow()
})
