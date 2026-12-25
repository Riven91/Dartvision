import { rotation, standings, swiss } from './schedule'
import { stages, type Cup, type Result } from './model'
export type Fixture = {
  id: string
  a: string
  b: string
  label: string
  stage: number
  col: number
  from: string[]
  score?: Result
  bye: boolean
}
type Slot = { id: string; from?: string }
const slot = (id: string): Slot => ({ id })
export function plan(t: Cup) {
  const ids = t.players.map((p) => p.id),
    list: Fixture[] = [],
    tables: { name: string; rows: ReturnType<typeof standings> }[] = [],
    eliminated: string[][] = []
  let col = 0,
    ranking: string[] = [],
    winner = '',
    tiedThird = false
  function add(id: string, x: Slot, y: Slot, label: string, stage: number) {
    const a = x.id,
      b = y.id,
      bye = !a || !b
    let score: Result | undefined = t.scores[id]
    if (score && (score.a !== a || score.b !== b)) score = undefined
    if (!score && !bye && a !== '?' && b !== '?' && (t.out.includes(a) || t.out.includes(b)))
      score = { a, b, w: t.out.includes(a) ? b : a, l: [0, 0], s: [0, 0], ms: 0, walk: true }
    list.push({
      id,
      a,
      b,
      label,
      stage,
      col,
      bye,
      score,
      from: [x.from, y.from].filter(Boolean) as string[],
    })
    return [
      { id: bye ? a || b : score?.w || '?', from: id },
      { id: bye ? '' : score ? (score.w === a ? b : a) : '?', from: id },
    ]
  }
  function league(group: string[], name: string, code: string) {
    const games: Result[] = [],
      byes: string[] = []
    let complete = true
    const rounds = t.mode === 4 ? [] : rotation(group, t.back)
    for (let r = 0; r < (t.mode === 4 ? t.rounds : rounds.length); r++) {
      const pairs = t.mode === 4 ? swiss(standings(t, group, games, byes), byes) : rounds[r]
      pairs.forEach(([a, b], i) => {
        const [win] = add(
          code + '-' + r + '-' + i,
          slot(a),
          slot(b),
          name + ' · Runde ' + (r + 1),
          t.mode === 3 ? 1 : 2,
        )
        const f = list.at(-1)!
        if (f.bye) byes.push(win.id)
        else if (f.score) games.push(f.score)
        else complete = false
      })
      col++
      if (!complete && t.mode === 4) break
    }
    const rows = standings(t, group, games, t.mode === 4 ? byes : [])
    tables.push({ name, rows })
    const result = rows.map((x) => x.id)
    if (complete && t.mode !== 4)
      for (let i = 0; i < rows.length;) {
        let j = i + 1
        while (j < rows.length && rows[j].key.join() === rows[i].key.join()) j++
        // Ladder playoff resolves a tied block without altering league points.
        let leader = slot(result[j - 1])
        for (let k = j - 2; k >= i; k--) {
          const [w, l] = add(
            code + '-tie-' + i + '-' + k,
            slot(result[k]),
            leader,
            name + ' · Entscheidung',
            2,
          )
          leader = w
          result[k + 1] = l.id
          col++
          if (w.id === '?') complete = false
        }
        result[i] = leader.id
        i = j
      }
    if (complete) rows.sort((a, b) => result.indexOf(a.id) - result.indexOf(b.id))
    return complete ? result : []
  }
  let seeds = ids
  if (t.mode === 2 || t.mode === 4) {
    ranking = league(ids, 'Tabelle', 'L')
    winner = ranking[0] || ''
  }
  if (t.mode === 3) {
    const groups = Array.from({ length: t.groups }, (_, i) =>
      league(
        ids.filter((_, k) => k % t.groups === i),
        'Gruppe ' + String.fromCharCode(65 + i),
        'G' + i,
      ),
    )
    seeds = groups.every((g) => g.length)
      ? Array.from({ length: t.q }, (_, i) => groups.map((g) => g[i])).flat()
      : []
  }
  if ((t.mode < 2 || t.mode === 3) && seeds.length) {
    let order = [1, 2]
    while (order.length < seeds.length) order = order.flatMap((x) => [x, 2 * order.length + 1 - x])
    let upper = order.map((n) => slot(seeds[n - 1] || ''))
    if (t.mode === 3) {
      // Assign the second side of each pairing by bipartite matching.
      const left = seeds.slice(0, upper.length / 2).map(slot)
      const right = upper.filter((_, i) => i % 2),
        match = new Map<number, number>()
      function assign(i: number, seen: Set<number>): boolean {
        for (let k = 0; k < right.length; k++) {
          const j = (i + k) % right.length
          if (
            seen.has(j) ||
            (right[j].id && ids.indexOf(left[i].id) % t.groups === ids.indexOf(right[j].id) % t.groups)
          )
            continue
          seen.add(j)
          if (!match.has(j) || assign(match.get(j)!, seen)) {
            match.set(j, i)
            return true
          }
        }
        return false
      }
      if (left.every((_, i) => assign(i, new Set())))
        for (const [j, i] of match) {
          upper[2 * i] = left[i]
          upper[2 * i + 1] = right[j]
        }
    }
    let lower: Slot[] = [],
      bronze: Slot[] = [],
      round = 0
    function play(slots: Slot[], prefix: string, stage: number, label: string, drop: boolean) {
      const won: Slot[] = [],
        lost: Slot[] = []
      for (let i = 0; i < slots.length; i += 2) {
        const [w, l] = add(prefix + '-' + i / 2, slots[i], slots[i + 1], label, stage)
        won.push(w)
        lost.push(l)
      }
      if (drop) eliminated.unshift(lost.map((x) => x.id).filter(Boolean))
      col++
      return { won, lost }
    }
    while (upper.length > 1) {
      const stage = ({ 2: 7, 4: 5, 8: 4, 16: 3 } as Record<number, number>)[upper.length] || 2
      const { won, lost } = play(
        upper,
        'W' + round,
        stage,
        (t.mode === 1 ? 'Gewinnerbaum · ' : '') + stages[stage],
        t.mode !== 1,
      )
      upper = won
      if (stage === 5) bronze = lost
      if (t.mode === 1) {
        if (!round) lower = lost
        else {
          if (lower.length > lost.length)
            lower = play(lower, 'A' + round, 2, 'Verliererbaum · ' + (2 * round - 1), true).won
          const cross = lost.slice().reverse()
          lower = play(
            lower.flatMap((x, i) => [x, cross[i]]),
            'B' + round,
            2,
            'Verliererbaum · ' + 2 * round,
            true,
          ).won
        }
      }
      round++
    }
    winner = upper[0].id
    if (t.mode === 1) {
      let [w, l] = add('grand', upper[0], lower[0], 'Grand Final', 8)
      col++
      if (t.reset && w.id !== '?' && w.id === lower[0].id)
        [w, l] = add('reset', l, w, 'Grand Final · Reset', 8)
      winner = w.id
      eliminated.unshift([l.id])
    } else if (t.third && seeds.length >= 4) {
      const [w, l] = add('third', bronze[0], bronze[1], 'Platz 3', 6)
      eliminated[1] = [w.id, l.id]
    } else tiedThird = eliminated[1]?.length === 2
    ranking = [winner, ...eliminated.flat()]
    if (ranking.includes('?')) winner = ''
    if (winner && t.mode === 3)
      ranking.push(...tables.flatMap((g) => g.rows.map((r) => r.id)).filter((i) => !ranking.includes(i)))
  }
  const last = Object.values(t.scores).at(-1)
  const rest = (f: Fixture) =>
    last ? +([last.a, last.b].includes(f.a) || [last.a, last.b].includes(f.b)) : 0
  const ready = list
    .filter((f) => !f.score && !f.bye && f.a !== '?' && f.b !== '?')
    .sort((a, b) => rest(a) - rest(b))
  return { list, tables, ranking, winner, ready, tiedThird }
}
