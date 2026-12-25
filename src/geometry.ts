export type Pt = { x: number; y: number }
export type Board = { r: number[]; full: boolean; name: string }
export const steel: Board = { r: [6.35, 15.9, 99, 107, 162, 170], full: false, name: 'Steeldart' }
export const soft: Board = { r: [7, 16, 101, 111, 160, 170], full: false, name: 'Softdart' }
export const order = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5]
const rad = Math.PI / 180
export function polar(a: number, r: number): Pt {
  return { x: r * Math.sin(rad * a), y: -r * Math.cos(rad * a) }
}
export function hit({ x, y }: Pt, board = steel) {
  const r = Math.hypot(x, y),
    [bull, outer, t1, t2, d1, d2] = board.r
  const angle = (Math.atan2(x, -y) / rad + 360) % 360
  const a = (angle + 9 + 1e-9) % 360
  const segment = order[Math.floor(a / 18)]
  const ring = Math.min(...board.r.map((v) => Math.abs(v - r)))
  const delta = Math.min(a % 18, 18 - (a % 18)) * rad
  const edge = Math.hypot(
    r * Math.sin(delta),
    Math.max(0, outer - r * Math.cos(delta), r * Math.cos(delta) - d2),
  )
  const radius = r + 1e-9
  const field =
    radius < bull
      ? 'Bull'
      : radius < outer
        ? '25'
        : r > d2 + 1e-9
          ? '0'
          : (radius >= d1 ? 'D' : radius >= t1 && radius < t2 ? 'T' : 'S') + segment
  return { field, r, angle, ring, edge, distance: Math.min(edge, ring) }
}
