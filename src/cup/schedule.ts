import type { Cup, Result } from './model'
export function rotation(ids: string[], back: boolean) {
  const a = ids.slice()
  if (a.length % 2) a.push('')
  const rounds: string[][][] = []
  for (let r = 1; r < a.length; r++) {
    rounds.push(a.slice(0, a.length / 2).map((x, i) => [x, a.at(-1 - i)!]))
    a.splice(1, 0, a.pop()!)
  }
  return back ? rounds.concat(rounds.map((r) => r.map(([a, b]) => [b, a]))) : rounds
}
export function standings(t: Cup, ids: string[], games: Result[], byes: string[] = []) {
  const rows = ids.map((id) => {
    let wins = 0,
      lost = 0,
      plus = 0,
      minus = 0
    const opponents: string[] = []
    for (const g of games)
      if (g.a === id || g.b === id) {
        const i = +(g.b === id)
        plus += g.l[i]
        minus += g.l[1 - i]
        opponents.push(i ? g.a : g.b)
        if (g.w === id) wins++
        else lost++
      }
    const pts = (wins + byes.filter((x) => x === id).length) * t.win + lost * t.loss
    return { id, wins, lost, plus, minus, pts, opponents, bh: 0, key: [] as number[] }
  })
  for (const x of rows) {
    x.bh = x.opponents.reduce((a, id) => a + rows.find((y) => y.id === id)!.pts, 0)
    const direct = games.filter(
      (g) => g.w === x.id && rows.some((y) => y.id === (g.a === x.id ? g.b : g.a) && y.pts === x.pts),
    ).length
    x.key = [
      +!t.out.includes(x.id),
      x.pts,
      ...(t.mode === 4
        ? [x.bh, x.plus - x.minus, x.wins]
        : t.tie.map((k) =>
            k === 'Siege'
              ? x.wins
              : k === 'Direkter Vergleich'
                ? direct
                : k === 'Legdifferenz'
                  ? x.plus - x.minus
                  : x.plus,
          )),
    ]
  }
  return rows.sort((a, b) => a.key.reduce((n, v, i) => n || b.key[i] - v, 0))
}
export function swiss(rows: ReturnType<typeof standings>, byes: string[]) {
  const seen = (a: string, b: string) => rows.find((x) => x.id === a)!.opponents.includes(b)
  const ids = rows.map((x) => x.id)
  const options =
    ids.length % 2
      ? ids
          .slice()
          .reverse()
          .sort((a, b) => byes.filter((x) => x === a).length - byes.filter((x) => x === b).length)
      : ['']
  let budget = 20000
  function pair(pool: string[]): string[][] | null {
    if (!pool.length) return []
    if (--budget < 0) return null
    const a = pool.reduce((a, b) =>
      pool.filter((x) => seen(b, x)).length > pool.filter((x) => seen(a, x)).length ? b : a,
    )
    for (const b of pool)
      if (a !== b && !seen(a, b)) {
        const tail = pair(pool.filter((x) => x !== a && x !== b))
        if (tail) return [[a, b], ...tail]
      }
    return null
  }
  for (const bye of options) {
    if (bye && byes.includes(bye) && !byes.includes(options[0])) break
    const result = pair(ids.filter((x) => x !== bye))
    if (result) return bye ? [...result, [bye, '']] : result
  }
  const bye = options[0],
    pool = ids.filter((x) => x !== bye),
    result = bye ? [[bye, '']] : []
  while (pool.length) {
    const a = pool.shift()!
    pool.sort((x, y) => +seen(a, x) - +seen(a, y))
    result.push([a, pool.shift()!])
  }
  return result
}
