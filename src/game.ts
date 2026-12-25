export type Out = 'Double' | 'Master' | 'Straight'
export type Config = {
  names: string[]
  start: number
  legs: number
  master?: boolean
  sets?: number
  lead?: boolean
  cap?: number
  first?: number
  doubleIn: boolean
  out: Out
  full: boolean
}
export const defaults: Config = {
  names: ['Spieler 1', 'Spieler 2'],
  start: 501,
  legs: 1,
  doubleIn: false,
  out: 'Double',
  full: false,
}
export type Entry = {
  id: string
  field?: string
  total?: number
  count?: number
  last?: string
  end?: boolean
}
export type Match = { config: Config; id: string; events: Entry[]; time: number }
export const uuid = (): string =>
  crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')
export const numbers = Array.from({ length: 20 }, (_, i) => i + 1)
const ranked = [20, 16, 18, 12, 10, 8, 14, 6, 4, 2, 19, 17, 15, 13, 11, 9, 7, 5, 3, 1]
const doubles = ranked.map((n) => 'D' + n).concat('Bull')
const triples = numbers.map((n) => 'T' + n).reverse()
const singles = numbers.map((n) => 'S' + n).reverse()
export const fields = [...doubles, ...triples, ...singles, '25', '0']
export function value(f: string, full = false) {
  if (f === 'Bull' || (full && f === '25')) return 50
  if (f === '25' || f === '0') return Number(f)
  return +f.slice(1) * ' SDT'.indexOf(f[0])
}
export function finish(f: string, c: Config) {
  return (
    doubles.includes(f) ||
    (c.full && f === '25') ||
    (c.out === 'Master' && triples.includes(f)) ||
    (c.out === 'Straight' && f !== '0')
  )
}
function opens(f: string, c: Config) {
  return (c.master && triples.includes(f)) || doubles.includes(f) || (c.full && f === '25')
}
// Exact-length search. A sum is one event, the path is only a feasibility witness.
export function route(
  rest: number,
  n: number,
  c: Config,
  inPlay = true,
  close = true,
  last?: string,
): string[] | null {
  if (!Number.isInteger(rest) || rest < 0 || rest > 60 * n || n < 1 || n > 3) return null
  const visit = (left: number, d: number, open: boolean): string[] | null => {
    if (left > d * 60 || left < 0) return null
    const choices =
      d === 1
        ? last
          ? [last]
          : fields
        : !open
          ? [...doubles, ...(c.master ? triples : []), '0']
          : [...triples, ...singles, '25', ...doubles, '0']
    for (const f of choices) {
      if (!fields.includes(f)) continue
      const ok = open || opens(f, c)
      const r = left - (ok ? value(f, c.full) : 0)
      if (d === 1) {
        if (r === 0 && (!close || (ok && finish(f, c)))) return [f]
      } else if (!close || r > 0) {
        const tail = visit(r, d - 1, ok)
        if (tail) return [f, ...tail]
      }
    }
    return null
  }
  return visit(rest, n, inPlay)
}
export function checkout(rest: number, darts: number, c: Config, open = true) {
  if (!c.start || !rest || rest > 180) return null
  for (let n = 1; n <= darts; n++) {
    // Prefer a high setup followed by a common double.
    const result = route(rest, n, c, open)
    if (result) return result
  }
  return null
}
function stats() {
  return {
    sets: 0,
    setLegs: 0,
    sixty: 0,
    bulls: 0,
    busts: 0,
    nine: 0,
    incompleteNine: false,
    firstPoints: 0,
    fastest: 0,
    legDarts: 0,
    darts: 0,
    points: 0,
    legs: 0,
    best: 0,
    hundreds: 0,
    big: 0,
    max: 0,
    highOut: 0,
    attempts: 0,
    success: 0,
    sums: 0,
  }
}
export type Stats = ReturnType<typeof stats>
export type Turn = {
  who: number
  items: Entry[]
  score: number
  darts: number
  bust: boolean
  won: boolean
  remaining: number
  openAtStart: boolean
}
function turn(who: number, remaining: number, openAtStart: boolean): Turn {
  return { who, items: [], score: 0, darts: 0, bust: false, won: false, remaining, openAtStart }
}
export function replay({ config: c, events, id }: Match) {
  const players = c.names.map((name) => ({
    name,
    rest: c.start,
    open: !c.doubleIn || !c.start,
    stats: stats(),
  }))
  const log: Turn[] = []
  let current = turn(c.first ?? 0, c.start, players[0].open),
    winner = -1,
    leg = 1
  const ids = new Set<string>()
  const legs: { id: string; setId: string; winner: number }[] = []
  for (const e of events) {
    if (winner >= 0 || ids.has(e.id)) continue
    const t = current,
      p = players[t.who],
      s = p.stats
    const count = e.end ? 0 : e.field ? 1 : (e.count ?? 3)
    if (count + t.darts > 3 || count < 0 || !Number.isInteger(count)) continue
    if (e.field) {
      if (!fields.includes(e.field)) continue
      if (c.start && checkout(p.rest, 1, c, p.open)) s.attempts++
      if (opens(e.field, c)) p.open = true
    } else if (!e.end) {
      if (t.darts || !count || e.total === undefined || !route(e.total, count, c, p.open, false, e.last))
        continue
      if (
        c.start &&
        e.total === p.rest &&
        (!e.last ||
          e.last === '0' ||
          (finish(e.last, c) && !route(e.total, count, c, p.open, true, e.last)))
      )
        continue
      if (e.total > 0) p.open = true
      s.sums++
    }
    ids.add(e.id)
    const points = e.field ? (p.open ? value(e.field, c.full) : 0) : (e.total ?? 0)
    const left = p.rest - points
    if (!e.end) t.items.push(e)
    s.darts += count
    t.darts += count
    t.score += points
    s.points += points
    if (!c.start) p.rest += points
    else if (
      left < 0 ||
      (left === 1 && c.out !== 'Straight') ||
      (left === 0 && (!finish(e.field || e.last || '0', c) || !p.open))
    ) {
      s.busts++
      t.bust = true
      s.points -= t.score
      t.score = 0
      p.rest = t.remaining
      p.open = t.openAtStart
    } else if (left === 0) {
      t.won = true
      p.rest = 0
      s.legs++
      if (e.field) s.success++
      s.highOut = Math.max(s.highOut, t.score)
      legs.push({
        id: id + '/leg/' + leg,
        setId: id + '/set/' + (1 + players.reduce((v, p) => v + p.stats.sets, 0)),
        winner: t.who,
      })
      s.setLegs++
      if (
        s.setLegs >= c.legs &&
        (!c.lead || s.setLegs - players[1 - t.who].stats.setLegs >= 2 || (c.cap && s.setLegs >= c.cap))
      ) {
        if (c.sets && c.sets > 0) s.sets++
        if (!c.sets || s.sets >= c.sets) winner = t.who
        else players.forEach((x) => (x.stats.setLegs = 0))
      }
    } else p.rest = left
    if (t.bust || t.won || e.end || t.darts === 3 || e.total !== undefined) {
      t.remaining = p.rest
      if (t.score >= 60) s.sixty++
      s.bulls += t.items.filter((x) => x.field === 'Bull').length
      if (s.legDarts < 9) {
        if (s.legDarts + t.darts > 9) s.incompleteNine = true
        s.nine += t.darts
        s.firstPoints += t.score
      }
      s.legDarts += t.darts
      if (t.won) {
        s.fastest = Math.min(s.fastest || Infinity, s.legDarts)
        players.forEach((x) => (x.stats.legDarts = 0))
      }
      log.push(t)
      s.best = Math.max(s.best, t.score)
      if (t.score >= 100) s.hundreds++
      if (t.score >= 140) s.big++
      if (t.score === 180) s.max++
      let next = (t.who + 1) % players.length
      if (t.won && winner < 0) {
        next = ((c.first ?? 0) + leg++) % players.length
        for (const player of players) {
          player.rest = c.start
          player.open = !c.doubleIn
        }
      }
      current = turn(next, players[next].rest, players[next].open)
    }
  }
  return { players, current, winner, leg, legs, log, active: players[current.who], previous: log.at(-1) }
}
export function undo(m: Match) {
  const events = m.events.slice(0, -1)
  return { ...m, events }
}
export const avg = (s: Stats) =>
  s.darts ? ((s.points * 3) / s.darts).toLocaleString('de', { maximumFractionDigits: 2 }) : '–'
