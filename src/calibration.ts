import { order, polar, type Pt, type Board } from './geometry'
export type Calibration = { key: string; h: number[]; error: number; passed: boolean; points: Pt[] }
export const refs = [0, 5, 10, 15, -1, 2, 7, 12, 17, 4, 9, 14, 19]
export function reference(i: number, b: Board) {
  const k = refs[i],
    angle = k < 0 ? -1 : k * 18 + 9
  return {
    label: k < 0 ? 'Bullseye' : order[k] + ' / ' + order[(k + 1) % 20],
    angle,
    target: polar(angle, k < 0 ? 0 : b.r[5]),
  }
}
export function map(h: number[], { x, y }: Pt) {
  const w = h[6] * x + h[7] * y + h[8]
  return { x: (h[0] * x + h[1] * y + h[2]) / w, y: (h[3] * x + h[4] * y + h[5]) / w }
}
export function inverse([a, b, c, d, e, f, g, h, i]: number[]) {
  return [
    e * i - f * h,
    c * h - b * i,
    b * f - c * e,
    f * g - d * i,
    a * i - c * g,
    c * d - a * f,
    d * h - e * g,
    b * g - a * h,
    a * e - b * d,
  ]
}
// Least squares in board coordinates. The centre is finite, so H33 can be fixed at one.
export function solve(src: Pt[], dst: Pt[]) {
  const rows = src.flatMap(({ x, y }, i) => {
    const { x: u, y: v } = dst[i]
    return [
      [x, y, 1, 0, 0, 0, -u * x, -u * y, u],
      [0, 0, 0, x, y, 1, -v * x, -v * y, v],
    ]
  })
  const m = Array.from({ length: 8 }, (_, i) =>
    Array.from({ length: 9 }, (_, j) => rows.reduce((s, r) => s + r[i] * r[j], 0)),
  )
  for (let i = 0; i < 8; i++) {
    let pivot = i
    for (let j = i + 1; j < 8; j++) if (Math.abs(m[j][i]) > Math.abs(m[pivot][i])) pivot = j
    ;[m[pivot], m[i]] = [m[i], m[pivot]]
    const scale = m[i][i]
    if (Math.abs(scale) < 1e-10) throw Error('Punkte liegen zu nah beieinander.')
    m[i] = m[i].map((v) => v / scale)
    for (let j = 0; j < 8; j++) if (i !== j) m[j] = m[j].map((v, k) => v - m[j][i] * m[i][k])
  }
  return [...m.map((r) => r[8]), 1]
}
export function calibrate(points: Pt[], b: Board, key: string): Calibration {
  if (points.length < 5) throw Error('Vier Grenzen und Bullseye markieren.')
  const targets = points.map((_, i) => reference(i, b).target)
  const h = solve(
    targets.filter((_, i) => i !== 4),
    points.filter((_, i) => i !== 4),
  )
  const inv = inverse(h)
  const errors = points.map((p, i) => {
    const a = map(inv, p)
    return Math.hypot(a.x - targets[i].x, a.y - targets[i].y)
  })
  const error = Math.sqrt(errors.reduce((s, e) => s + e * e, 0) / errors.length)
  const rim = order.map((_, i) => map(h, polar(i * 18, b.r[5])))
  if (
    rim.some((p, i) => {
      const q = rim[(i + 1) % 20],
        r = rim[(i + 2) % 20]
      return (
        !((q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x) > 0.00006) ||
        p.x < 0 ||
        p.y < 0 ||
        p.x > 1 ||
        p.y > 1
      )
    }) ||
    Math.max(...errors) > b.r[5] * 0.04 ||
    error > 3.5
  )
    throw Error('Punkte vertauscht, zu ungenau oder Scheibe unvollständig. Grenzen und Bull prüfen.')
  return { key, h, error, points, passed: false }
}
export function overlay(canvas: HTMLCanvasElement, h: number[], b: Board) {
  const ctx = canvas.getContext('2d')!
  ctx.lineWidth = Math.max(1.5, canvas.width / 700)
  ctx.strokeStyle = 'rgba(36,255,164,.82)'
  const line = (p: Pt) => {
    const q = map(h, p)
    ctx.lineTo(q.x * canvas.width, q.y * canvas.height)
  }
  for (const r of b.r) {
    ctx.beginPath()
    for (let a = 0; a <= 360; a += 2) line(polar(a, r))
    ctx.stroke()
  }
  order.forEach((_, i) => {
    ctx.beginPath()
    line(polar(18 * i + 9, b.r[1]))
    line(polar(18 * i + 9, b.r[5]))
    ctx.stroke()
  })
}
export function rectify(frame: HTMLCanvasElement, h: number[], b: Board, size = 420) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const w = frame.width,
    l = frame.height
  const src = frame.getContext('2d')!.getImageData(0, 0, w, l).data
  const ctx = canvas.getContext('2d')!,
    out = ctx.createImageData(size, size)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const point = map(h, { x: (x / size - 0.5) * b.r[5] * 2.14, y: (y / size - 0.5) * b.r[5] * 2.14 })
      if (point.x < 0 || point.x >= 1 || point.y < 0 || point.y >= 1) continue
      const i = (Math.floor(point.y * l) * w + Math.floor(point.x * w)) * 4,
        j = (y * size + x) * 4
      for (let k = 0; k < 4; k++) out.data[j + k] = src[i + k]
    }
  ctx.putImageData(out, 0, 0)
  return canvas
}
