import { uuid, type Match, type Out } from '../game'
export const formats = [
  'Einfaches K.-o.',
  'Doppel-K.-o.',
  'Jeder gegen jeden',
  'Gruppen + K.-o.',
  'Schweizer System',
]
export const stages = [
  'Standard',
  'Gruppenphase',
  'Vorrunde',
  'Achtelfinale',
  'Viertelfinale',
  'Halbfinale',
  'Platz 3',
  'Finale',
  'Grand Final',
]
export type Player = { id: string; name: string; nick: string; color: string }
export const person = (name: string): Player => ({ id: uuid(), name, nick: '', color: '#29e597' })
export const rule = {
  start: 501,
  entry: 'Straight',
  out: 'Double' as Out,
  kind: 'First to Legs',
  count: 1,
  legs: 3,
  lead: false,
  cap: 0,
  first: 'Zufällig',
}
export type Rule = typeof rule
export type Result = {
  a: string
  b: string
  w: string
  l: number[]
  s: number[]
  game?: Match
  ms: number
  walk?: boolean
}
export type Cup = {
  version: 1
  id: string
  name: string
  mode: number
  players: Player[]
  rules: Record<number, Rule>
  groups: number
  q: number
  rounds: number
  back: boolean
  third: boolean
  reset: boolean
  win: number
  loss: number
  tie: string[]
  scores: Record<string, Result>
  out: string[]
  started: number
  end: number
  status: string
  active?: { key: string; game: Match; a: string; b: string; pausedAt?: number }
  revision: number
}
export const criteria = ['Legdifferenz', 'Direkter Vergleich', 'Siege', 'Gewonnene Legs']
export function create(): Cup {
  return {
    version: 1,
    id: uuid(),
    name: 'Dartabend',
    mode: 0,
    players: [],
    rules: { 0: { ...rule } },
    groups: 2,
    q: 1,
    rounds: 2,
    back: false,
    third: false,
    reset: true,
    win: 2,
    loss: 0,
    tie: [...criteria],
    scores: {},
    out: [],
    started: 0,
    end: 0,
    status: 'Entwurf',
    revision: 0,
  }
}
export const target = (r: Rule) => (r.kind.startsWith('Best') ? (r.count + 1) / 2 : r.count)
export function validate(t: Cup) {
  const n = t.players.length
  if (!t.name.trim()) return 'Turniernamen eingeben'
  if (n < 2 || n > 32) return '2 bis 32 Spieler erforderlich'
  if (t.players.some((p) => !p.name.trim()) || new Set(t.players.map((p) => p.id)).size !== n)
    return 'Spieler prüfen'
  if (!Number.isInteger(t.mode) || !formats[t.mode]) return 'Turniermodus wählen'
  const range = (x: number, b: number, a = 1) => Number.isInteger(x) && x >= a && x <= b
  if (t.mode === 3 && (!range(t.groups, Math.min(8, n), 2) || !range(t.q, Math.floor(n / t.groups))))
    return 'Ungültige Gruppen oder zu viele Qualifikanten'
  if (t.mode === 4 && !range(t.rounds, n - 1 + (n % 2)))
    return 'Rundenzahl zwischen 1 und ' + (n - 1 + (n % 2))
  if (!range(t.win, 100) || !range(t.loss, t.win - 1, 0))
    return 'Siegpunkte müssen höher als Niederlagenpunkte sein'
  if (!t.rules[0]) return 'Grundregeln fehlen'
  for (const r of Object.values(t.rules)) {
    const legs = r.kind.endsWith('Sets') ? r.legs : target(r)
    if (
      !['Zufällig', 'Manuell', 'Ausbullen', 'Erster Spieler'].includes(r.first) ||
      !range(r.start, 9999, 2) ||
      !range(r.count, 99) ||
      !range(r.legs, 99) ||
      !['Straight', 'Master', 'Double'].includes(r.entry) ||
      !['Straight', 'Master', 'Double'].includes(r.out) ||
      !['Best of Legs', 'First to Legs', 'Best of Sets', 'First to Sets'].includes(r.kind) ||
      (r.kind.startsWith('Best') && !(r.count % 2)) ||
      (r.lead && r.cap !== 0 && !range(r.cap, 199, legs + 1))
    )
      return 'Regeln prüfen. Best of braucht eine ungerade Zahl. Entscheidungsziel über dem Legziel wählen.'
  }
  return ''
}
export function display(t: Cup, id: string) {
  const p = t.players.find((x) => x.id === id)
  if (!p) return id ? 'Offen' : 'Freilos'
  const str = p.nick || p.name
  return (
    str +
    (t.players.filter((x) => (x.nick || x.name) === str).length > 1
      ? ' #' + (t.players.indexOf(p) + 1)
      : '')
  )
}
