import { replay } from '../game'
import { display, type Cup, type Result } from './model'
import type { Fixture } from './engine'
export const duration = (ms: number) =>
  Math.floor(ms / 60000) + ' min ' + Math.floor((ms / 1000) % 60) + ' s'
export function report(t: Cup, games: Result[], ranking: string[] = [], shared = false) {
  const data = games.map((g) => ({ g, state: g.game && replay(g.game) }))
  return t.players.map(({ id }) => {
    let played = 0,
      unknown = false,
      incompleteNine = false,
      wins = 0,
      n = 0,
      legs = 0,
      lost = 0,
      sets = 0,
      against = 0,
      darts = 0,
      pts = 0,
      nine = 0,
      first = 0,
      best = 0,
      high = 0,
      outs = 0,
      attempt = 0,
      sixty = 0,
      hundred = 0,
      big = 0,
      max = 0,
      bull = 0,
      bust = 0,
      fast = 0,
      time = 0,
      sums = 0
    for (const { g, state } of data) {
      if (g.a !== id && g.b !== id) continue
      const i = +(g.b === id)
      n++
      wins += +(g.w === id)
      legs += g.l[i]
      lost += g.l[1 - i]
      sets += g.s[i]
      against += g.s[1 - i]
      time += g.ms
      const s = state?.players[i].stats
      if (!s) {
        if (!g.walk) unknown = true
        continue
      }
      played++
      darts += s.darts
      pts += s.points
      incompleteNine ||= s.incompleteNine
      nine += s.nine
      first += s.firstPoints
      best = Math.max(best, s.best)
      high = Math.max(high, s.highOut)
      outs += s.success
      attempt += s.attempts
      sixty += s.sixty
      hundred += s.hundreds
      big += s.big
      max += s.max
      bull += s.bulls
      bust += s.busts
      sums += s.sums
      if (s.fastest) fast = Math.min(fast || Infinity, s.fastest)
    }
    const place = ranking.indexOf(id) + 1
    const reliable = !!played && !unknown
    return {
      Spieler: display(t, id),
      Platz: place ? (shared && place === 4 ? 3 : place) : '–',
      Gespielt: played,
      Wertungen: n,
      Siege: wins,
      Niederlagen: n - wins,
      Siegquote: n ? ((wins * 100) / n).toFixed(1) + '%' : '–',
      Legs: legs,
      Gegenlegs: lost,
      Differenz: legs - lost,
      Sets: sets,
      Gegensets: against,
      Darts: (reliable && darts) || '–',
      Average: reliable && darts ? +((3 * pts) / darts).toFixed(2) : '–',
      'First 9': reliable && !incompleteNine && nine ? +((3 * first) / nine).toFixed(2) : '–',
      Aufnahme: reliable ? best : '–',
      Checkout: reliable ? high : '–',
      Checkoutquote: reliable && attempt && !sums ? ((outs * 100) / attempt).toFixed(1) + '%' : '–',
      '60+': reliable ? sixty : '–',
      '100+': reliable ? hundred : '–',
      '140+': reliable ? big : '–',
      '180': reliable ? max : '–',
      Bullseyes: sums || !reliable ? '–' : bull,
      Busts: reliable ? bust : '–',
      'Bestes Leg': (reliable && fast) || '–',
      Spielzeit: reliable ? duration(time) : '–',
    }
  })
}
export function results(t: Cup, list: Fixture[]) {
  return list.flatMap((f) =>
    f.score
      ? [
          {
            Phase: f.label,
            A: display(t, f.a),
            B: display(t, f.b),
            Sieger: display(t, f.score.w),
            Legs: f.score.l.join(' : '),
            Sets: f.score.s.join(' : '),
            Dauer: duration(f.score.ms),
            Art: f.score.walk ? 'kampflos' : f.score.game ? 'gespielt' : 'korrigiert',
          },
        ]
      : [],
  )
}
export function download(t: Cup, name: string, rows?: object[]) {
  const csv = (r: unknown[]) =>
    r
      .map(
        (x) =>
          '"' +
          String(x)
            .replace(/^([=+@-])/, "'$1")
            .replaceAll('"', '""') +
          '"',
      )
      .join(';')
  const content = rows
    ? '\ufeff' +
      [csv(Object.keys(rows[0] || {})), ...rows.map((r) => csv(Object.values(r)))].join('\r\n')
    : JSON.stringify(t)
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([content], { type: rows ? 'text/csv' : 'application/json' }))
  a.download = t.name + '-' + name + (rows ? '.csv' : '.json')
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
