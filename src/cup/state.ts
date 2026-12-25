import { replay, uuid, fields, type Match } from '../game'
import { plan, type Fixture } from './engine'
import { criteria, target, display, validate, type Cup, type Result } from './model'
export function begin(t: Cup, f: Fixture, first: number, full: boolean, now: number, id: string): Cup {
  if (
    t.active ||
    t.status !== 'Läuft' ||
    !plan(t).ready.some((x) => x.id === f.id && x.a === f.a && x.b === f.b)
  )
    return t
  const r = t.rules[f.stage] || t.rules[0],
    sets = r.kind.endsWith('Sets')
  const game = {
    id,
    time: now,
    events: [],
    config: {
      names: [display(t, f.a), display(t, f.b)],
      start: r.start,
      legs: sets ? r.legs : target(r),
      sets: sets ? target(r) : undefined,
      lead: r.lead,
      cap: r.cap,
      first,
      full,
      out: r.out,
      doubleIn: r.entry !== 'Straight',
      master: r.entry === 'Master',
    },
  }
  return { ...t, active: { key: f.id, a: f.a, b: f.b, game } }
}
export function score(t: Cup, m: Match, now: number) {
  const a = t.active
  if (!a || m.id !== a.game.id || t.status !== 'Läuft') return t
  const r = replay(m)
  if (r.winner < 0) return { ...t, active: { ...a, game: m } }
  return settle(
    {
      ...t,
      active: undefined,
      scores: {
        ...t.scores,
        [a.key]: {
          a: a.a,
          b: a.b,
          w: r.winner ? a.b : a.a,
          l: r.players.map((x) => x.stats.legs),
          s: r.players.map((x) => x.stats.sets),
          game: m,
          ms: Math.max(0, now - m.time),
        },
      },
    },
    now,
  )
}
export function settle(t: Cup, now: number) {
  const done = !!plan(t).winner
  return { ...t, status: done ? 'Beendet' : 'Läuft', end: done ? now : 0 }
}
export function revise(t: Cup, key: string, r?: Result) {
  const scores = { ...t.scores }
  if (r) scores[key] = r
  else delete scores[key]
  const next = { ...t, scores }
  const keep = new Set(
    plan(next)
      .list.filter((f) => f.score === scores[f.id])
      .map((f) => f.id),
  )
  const affected = Object.keys(scores).filter((id) => !keep.has(id))
  affected.forEach((id) => delete scores[id])
  return { next, affected }
}
export function check(t: Cup) {
  if (
    t.version !== 1 ||
    validate(t) ||
    !['Läuft', 'Pause', 'Beendet', 'Abgebrochen', 'Archiv'].includes(t.status) ||
    !Array.isArray(t.tie) ||
    !Array.isArray(t.out) ||
    !Number.isFinite(t.started) ||
    !t.started ||
    t.players.some(
      (p) =>
        typeof p.id !== 'string' ||
        !p.id ||
        p.id === '?' ||
        typeof p.nick !== 'string' ||
        typeof p.color !== 'string',
    )
  )
    throw Error()
  if (
    !t.id ||
    typeof t.id !== 'string' ||
    !Number.isInteger(t.revision) ||
    !Number.isFinite(t.end) ||
    !t.tie.every((x) => criteria.includes(x)) ||
    !t.out.every((x) => t.players.some((p) => p.id === x)) ||
    [t.third, t.back, t.reset].some((x) => typeof x !== 'boolean')
  )
    throw Error()
  const p = plan(t)
  function verify(m: Match, key: string) {
    const f = p.list.find((x) => x.id === key)
    if (!f) throw Error()
    const rule = t.rules[f.stage] || t.rules[0]
    const sets = rule.kind.endsWith('Sets')
    if (
      m.config.start !== rule.start ||
      m.config.out !== rule.out ||
      m.config.legs !== (sets ? rule.legs : target(rule)) ||
      m.config.sets !== (sets ? target(rule) : undefined) ||
      m.config.master !== (rule.entry === 'Master') ||
      m.config.doubleIn !== (rule.entry !== 'Straight') ||
      m.config.lead !== rule.lead ||
      m.config.cap !== rule.cap
    )
      throw Error()
    if (
      !m.id ||
      !Number.isFinite(m.time) ||
      !Array.isArray(m.config.names) ||
      !m.config.names.every((n) => typeof n === 'string') ||
      m.config.names.length !== 2 ||
      !Number.isInteger(m.config.start) ||
      m.config.start < 2 ||
      ![0, 1].includes(m.config.first ?? 0) ||
      new Set(m.events.map((x) => x.id)).size !== m.events.length ||
      m.events.some(
        (e) =>
          !e.id ||
          typeof e.id !== 'string' ||
          [!!e.field, e.total !== undefined, !!e.end].filter(Boolean).length !== 1 ||
          (e.field && !fields.includes(e.field)) ||
          (e.last && !fields.includes(e.last)),
      )
    )
      throw Error()
    const state = replay(m)
    if (
      [...state.log, state.current].reduce((n, v) => n + v.items.length, 0) !==
      m.events.filter((e) => !e.end).length
    )
      throw Error()
    return state
  }
  for (const [id, g] of Object.entries(t.scores)) {
    if (
      !p.list.some((f) => !f.bye && f.score === g && f.id === id) ||
      ![g.a, g.b].includes(g.w) ||
      g.l.length !== 2 ||
      g.s.length !== 2 ||
      ![...g.l, ...g.s].every((v) => Number.isSafeInteger(v) && v >= 0) ||
      !Number.isFinite(g.ms) ||
      g.ms < 0
    )
      throw Error()
    if (g.game) {
      const state = verify(g.game, id)
      if (
        state.winner !== +(g.w === g.b) ||
        state.players.some((x, i) => x.stats.legs !== g.l[i] || x.stats.sets !== g.s[i])
      )
        throw Error()
    }
  }
  if (
    t.active &&
    (!p.ready.some((f) => f.id === t.active!.key && f.a === t.active!.a && f.b === t.active!.b) ||
      verify(t.active.game, t.active.key).winner >= 0)
  )
    throw Error()
  if (t.status === 'Beendet' && !p.winner) throw Error()
  return t
}
export function imported(raw: string) {
  const cup = check(JSON.parse(raw))
  if (cup.active && !cup.active.pausedAt) cup.active.pausedAt = Date.now()
  return { ...cup, id: uuid(), revision: 0 }
}
