import { hit, type Board, type Pt } from './geometry'
import { map, inverse } from './calibration'
export const labels = {
  INITIALIZING: 'Startet',
  CALIBRATING: 'Kalibrierung',
  WAITING_FOR_STABILITY: 'Bild stabilisieren',
  READY: 'Wurfbereit',
  MOTION_DETECTED: 'Bewegung',
  ANALYZING: 'Analyse',
  HIT_CANDIDATE: 'Treffer prüfen',
  CONFIRMED: 'Gewertet',
  UNCERTAIN: 'Spitze markieren',
  WAITING_FOR_REMOVAL: 'Darts entfernen',
  PAUSED: 'Pausiert',
  RECALIBRATION_REQUIRED: 'Kameraposition prüfen',
}
export type State = keyof typeof labels
export type Gray = { w: number; h: number; p: Uint8Array }
export type Options = {
  board: Board
  H: number[]
  delay: number
  sensitivity: number
  error: number
  debug: boolean
}
export type Candidate = {
  id: string
  tip: Pt
  other: Pt
  quality: number
  field: string
  ambiguous: boolean
  distance: number
}
export type Result = {
  state: State
  proposal?: Candidate
  mask?: Gray
  diff?: Gray
  detail: boolean
  removed?: boolean
  ms?: number
  backend?: string
}
export type Morph = (mask: Gray) => void
const abs = Math.abs
export function grayscale(bytes: Uint8ClampedArray, w: number, h: number): Gray {
  const p = new Uint8Array(w * h)
  for (let i = 0, j = 0; i < p.length; i++, j += 4)
    p[i] = (77 * bytes[j] + 150 * bytes[j + 1] + 29 * bytes[j + 2]) >> 8
  return { w, h, p }
}
// Estimate translation in the image plane, before mapping any tip onto the board.
function register(a: Gray, b: Gray, range: number) {
  const { w, h } = a,
    p = a.p,
    q = b.p
  const step = Math.max(2, Math.floor(Math.min(w, h) / 42))
  function cost(dx: number, dy: number) {
    let s = 0,
      n = 0
    for (let y = range + 1; y < h - range - 1; y += step)
      for (let x = range + 1; x < w - range - 1; x += step) {
        const i = y * w + x,
          j = i + dx + dy * w
        s += Math.min(
          48,
          abs(p[i] - p[i - 1] - q[j] + q[j - 1]) + abs(p[i] - p[i - w] - q[j] + q[j - w]),
        )
        n++
      }
    return s / n
  }
  let dx = 0,
    dy = 0,
    best = cost(0, 0)
  if (best > 1.3)
    for (let y = -range; y <= range; y++)
      for (let x = -range; x <= range; x++) {
        const s = cost(x, y)
        if (s + 0.18 < best) {
          best = s
          dx = x
          dy = y
        }
      }
  if (!dx && !dy) return { image: b, shift: 0 }
  const out = p.slice()
  for (let y = Math.max(0, -dy); y < h - Math.max(0, dy); y++) {
    const i = y * w + Math.max(0, -dx),
      j = i + dx + dy * w
    out.set(q.subarray(j, j + w - abs(dx)), i)
  }
  return { image: { w, h, p: out }, shift: Math.hypot(dx, dy) }
}
function difference(a: Gray, b: Gray, threshold: number) {
  const p = a.p,
    q = b.p
  let sum = 0,
    n = 0,
    noise = 0,
    changed = 0
  for (let i = 0; i < p.length; i += 3) {
    sum += q[i] - p[i]
    n++
  }
  const light = sum / n
  for (let i = 0; i < p.length; i += 3) {
    const d = abs(p[i] - q[i] + light)
    if (d > threshold) changed++
    noise += Math.min(12, d)
  }
  return { light: abs(light), ratio: changed / n, noise: noise / n }
}
function mean(images: Gray[]): Gray {
  const { w, h } = images[0],
    p = new Uint8Array(w * h)
  for (let i = 0; i < p.length; i++)
    p[i] = Math.round((images[0].p[i] + images[1].p[i] + images[2].p[i]) / 3)
  return { w, h, p }
}
export function morph({ w, p }: Gray) {
  const tmp = new Uint8Array(p.length)
  // Close tiny gaps, then open isolated specks using a cross element.
  for (const dilate of [true, false, false, true]) {
    for (let i = w + 1; i < p.length - w - 1; i++) {
      const s = p[i] + p[i - 1] + p[i + 1] + p[i - w] + p[i + w]
      tmp[i] = (dilate ? s > 0 : s === 1275) ? 255 : 0
    }
    p.set(tmp)
  }
}
function segment(a: Gray, b: Gray, threshold: number, filter: Morph) {
  const { w, h, p } = a,
    q = b.p
  const mask = new Uint8Array(w * h),
    diff = new Uint8Array(w * h)
  const block = Math.max(12, Math.round(Math.min(w, h) * 0.08))
  let sharp = 0
  let base = 0
  for (let i = 0; i < p.length; i++) base += q[i] - p[i]
  base /= p.length
  for (let y = 1; y < h - 1; y += block)
    for (let x = 1; x < w - 1; x += block) {
      const endX = Math.min(x + block, w - 1),
        endY = Math.min(y + block, h - 1)
      let offset = 0
      for (let v = y; v < endY; v++)
        for (let u = x; u < endX; u++)
          offset +=
            base +
            Math.max(-threshold * 0.68, Math.min(threshold * 0.68, q[v * w + u] - p[v * w + u] - base))
      offset /= (endX - x) * (endY - y)
      for (let v = y; v < endY; v++)
        for (let u = x; u < endX; u++) {
          const i = v * w + u
          const d =
            abs(q[i] - p[i] - offset) * 0.5 +
            (abs(q[i - 1] - p[i - 1] - offset) +
              abs(q[i + 1] - p[i + 1] - offset) +
              abs(q[i - w] - p[i - w] - offset) +
              abs(q[i + w] - p[i + w] - offset)) *
              0.125
          sharp += abs(q[i] - q[i - 1]) + abs(q[i] - q[i - w])
          diff[i] = Math.min(255, d * 2)
          if (d > threshold) mask[i] = 255
        }
    }
  const image = { w, h, p: mask }
  filter(image)
  return { image, diff: { w, h, p: diff }, sharp: sharp / (w * h) }
}
function components({ w, h, p }: Gray) {
  const work = p.slice(),
    queue = new Int32Array(w * h),
    out = []
  const size = Math.min(w, h)
  for (let i = w; i < work.length - w; i++) {
    if (!work[i]) continue
    let n = 1,
      x = 0,
      y = 0,
      xx = 0,
      yy = 0,
      xy = 0
    work[i] = 0
    queue[0] = i
    for (let k = 0; k < n; k++) {
      const j = queue[k],
        u = j % w,
        v = Math.floor(j / w)
      x += u
      y += v
      xx += u * u
      yy += v * v
      xy += u * v
      for (let row = j - w; row <= j + w; row += w)
        for (let z = row - 1; z <= row + 1; z++)
          if (work[z]) {
            work[z] = 0
            queue[n++] = z
          }
    }
    if (n < Math.max(14, size * size * 0.0001) || n > w * h * 0.065) continue
    x /= n
    y /= n
    const theta = 0.5 * Math.atan2(2 * (xy / n - x * y), xx / n - x * x - yy / n + y * y),
      cx = Math.cos(theta),
      cy = Math.sin(theta)
    let lo = Infinity,
      hi = -Infinity,
      min = Infinity,
      max = -Infinity
    const axis = (j: number) => ((j % w) - x) * cx + (Math.floor(j / w) - y) * cy
    const normal = (j: number) => -((j % w) - x) * cy + (Math.floor(j / w) - y) * cx
    for (let k = 0; k < n; k++) {
      const r = axis(queue[k]),
        s = normal(queue[k])
      lo = Math.min(lo, r)
      hi = Math.max(hi, r)
      min = Math.min(min, s)
      max = Math.max(max, s)
    }
    const length = hi - lo,
      width = max - min + 1,
      aspect = length / width
    if (length < size * 0.048 || length > size * 0.74 || aspect < 1.65 || n / length > size * 0.084)
      continue
    // Compare both terminal sections independently. Broad flights should lose to a thin shaft.
    function endpoint(first: boolean) {
      let mass = 0,
        total = 0,
        count = 0
      const end = first ? lo : hi
      for (let k = 0; k < n; k++) {
        const d = abs(axis(queue[k]) - end)
        if (d < length * 0.3) mass++
        if (d < Math.max(2, length * 0.045)) {
          total += normal(queue[k])
          count++
        }
      }
      return { mass, x: x + end * cx - (total / count) * cy, y: y + end * cy + (total / count) * cx }
    }
    const a = endpoint(true),
      b = endpoint(false)
    const [tip, other] = a.mass < b.mass ? [a, b] : [b, a]
    const ratio = other.mass / tip.mass
    out.push({
      tip,
      other,
      ratio,
      aspect,
      length,
      fill: n / (length * width),
      weight: length * Math.min(aspect, 5) * Math.min(2, ratio),
    })
  }
  return out.sort((a, b) => b.weight - a.weight)
}
export class Detector {
  state: State = 'WAITING_FOR_STABILITY'
  private ref?: Gray
  private empty?: Gray
  private low?: Gray
  private before?: Gray
  private anchor?: Gray
  private samples: Gray[] = []
  private since = 0
  private noise = 2
  private locked?: Gray
  private pending = false
  private serial = 0
  private moving = 0
  private lowSamples: Gray[] = []
  private accepted = 0
  private removing = false
  constructor(
    private opt: Options,
    public filter: Morph = morph,
  ) {}
  command(kind: 'confirm' | 'remove' | 'reset' | 'free' | 'discard') {
    if (kind === 'reset') this.removing = false
    if (kind === 'remove') {
      this.removing = true
      this.state = 'WAITING_FOR_REMOVAL'
    } else if (kind === 'free') {
      this.accepted = 0
      this.removing = false
      this.empty = undefined
      this.ref = undefined
      this.low = undefined
      this.state = 'WAITING_FOR_STABILITY'
    } else if (kind === 'confirm' && this.locked) {
      this.ref = this.locked
      this.accepted++
      this.state = 'CONFIRMED'
    } else {
      if (kind === 'confirm') this.accepted++
      this.ref = undefined
      this.low = undefined
      this.state = 'WAITING_FOR_STABILITY'
    }
    this.locked = undefined
    this.pending = false
    this.samples = []
    this.lowSamples = []
    this.since = 0
  }
  step(frame: Gray, time: number): Result {
    const result = (extra: Partial<Result> = {}): Result => ({
      state: this.state,
      detail: this.pending,
      ...extra,
    })
    if (this.locked || this.state === 'RECALIBRATION_REQUIRED') return result()
    const opt = this.opt,
      t = Math.max(13, (16 + this.noise * 3) / opt.sensitivity)
    const target = this.pending ? this.empty : this.anchor
    const { image, shift } = target
      ? register(target, frame, this.pending ? 7 : 4)
      : { image: frame, shift: 0 }
    const limit = Math.min(frame.w, frame.h) * 0.009
    if (shift > Math.max(1.7, limit) && !this.removing) {
      this.state = 'RECALIBRATION_REQUIRED'
      return result()
    }
    if (!this.pending) {
      this.anchor ??= image
      const changes = this.before ? difference(this.before, image, t) : null
      this.before = image
      if (!changes || changes.ratio > 0.0016 || changes.light > 8) {
        this.since = time
        this.lowSamples = []
        this.state = this.removing
          ? 'WAITING_FOR_REMOVAL'
          : changes
            ? 'MOTION_DETECTED'
            : 'WAITING_FOR_STABILITY'
        return result()
      }
      this.noise = 0.8 * this.noise + 0.2 * changes.noise
      if (this.since === 0) this.since = time
      if (time - this.since < opt.delay && !this.lowSamples.length) return result()
      this.lowSamples.push(image)
      if (this.lowSamples.length < 3) return result()
      const current = mean(this.lowSamples)
      this.lowSamples = []
      const delta = this.low && difference(this.low, current, t)
      if (delta && (delta.light > 34 || delta.ratio > 0.14)) {
        if (++this.moving >= 3 && !this.removing) this.state = 'RECALIBRATION_REQUIRED'
        else this.state = this.removing ? 'WAITING_FOR_REMOVAL' : 'MOTION_DETECTED'
        return result()
      }
      this.moving = 0
      if (delta && delta.ratio < 0.00032 && !this.removing) {
        this.state = 'READY'
        return result()
      }
      this.low = current
      this.pending = true
      this.state = this.removing ? 'WAITING_FOR_REMOVAL' : 'ANALYZING'
      return result()
    }
    const prev = this.samples.at(-1)
    if (prev && difference(prev, image, t).ratio > 0.002) {
      this.since = time
      this.samples = []
      this.pending = false
      this.low = undefined
      this.state = this.removing ? 'WAITING_FOR_REMOVAL' : 'MOTION_DETECTED'
      return result()
    }
    this.samples.push(image)
    if (this.samples.length < 3) return result()
    const stable = mean(this.samples),
      first = this.samples[0]
    this.pending = false
    this.samples = []
    this.empty ??= stable
    const blank = difference(this.empty, stable, t)
    if (this.removing) {
      if (blank.ratio < 0.0004 && blank.light < 16) {
        this.ref = stable
        this.accepted = 0
        this.removing = false
        this.state = 'READY'
        return result({ removed: true })
      }
      return result()
    }
    this.state = 'READY'
    if (!this.ref) {
      this.ref = stable
      return result()
    }
    const change = difference(this.ref, stable, t)
    if (change.ratio > 0.1 || change.light > 34) {
      this.state = 'RECALIBRATION_REQUIRED'
      return result()
    }
    if (change.ratio < 0.00018) return result()
    if (this.accepted && blank.ratio + 0.0002 < difference(this.empty, this.ref, t).ratio) {
      this.ref = stable
      return result()
    }
    const { image: mask, diff, sharp } = segment(this.ref, stable, t, this.filter)
    const debug = opt.debug ? { mask, diff } : {}
    const [best, second] = components(mask)
    if (!best) return result(debug)
    const { w, h } = stable
    const normalize = (p: Pt) => ({ x: p.x / w, y: p.y / h })
    const tip = normalize(best.tip),
      other = normalize(best.other)
    const zone = hit(map(inverse(opt.H), tip), opt.board)
    const rival = !!second && second.weight > best.weight * 0.45
    const early = components(segment(this.ref, first, t, this.filter).image)[0]
    const drift = early ? Math.hypot(early.tip.x - best.tip.x, early.tip.y - best.tip.y) : Infinity
    const clipped =
      Math.min(tip.x, tip.y, 1 - tip.x, 1 - tip.y, other.x, other.y, 1 - other.x, 1 - other.y) < 0.008
    let overlap = false
    for (let y = -5; y <= 5; y++)
      for (let x = -5; x <= 5; x++) {
        const i = Math.round(best.tip.y + y) * w + Math.round(best.tip.x + x)
        if (abs(this.ref.p[i] - this.empty.p[i]) > t) overlap = true
      }
    const ambiguous =
      clipped ||
      best.ratio < 1.45 ||
      rival ||
      drift > 4 ||
      overlap ||
      best.length < Math.min(w, h) * 0.095
    const raw =
      100 -
      opt.error * 4 -
      Math.max(0, 6 - sharp) * 2 -
      Math.max(0, 3 - best.aspect) * 7 -
      Math.max(0, 2.4 - best.ratio) * 10 -
      Math.max(0, 0.35 - best.fill) * 40 -
      Math.max(0, 4 - zone.distance) * 6 -
      Math.min(18, drift * 3) -
      (rival ? 20 : 0)
    const quality = Math.max(
      0,
      Math.round(Math.min(ambiguous ? 44 : zone.distance < 2.5 ? 72 : 100, raw)),
    )
    this.locked = stable
    this.state = quality < 50 ? 'UNCERTAIN' : 'HIT_CANDIDATE'
    return result({
      ...debug,
      proposal: {
        id: String(++this.serial),
        tip,
        other,
        quality,
        field: zone.field,
        ambiguous,
        distance: zone.distance,
      },
    })
  }
}
