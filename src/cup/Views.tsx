import { Trophy } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { avg, checkout, replay } from '../game'
import type { Fixture, plan } from './engine'
import { display, type Cup } from './model'
import { duration, report } from './report'
export function full() {
  if (document.fullscreenElement) void document.exitFullscreen()
  else document.documentElement.requestFullscreen?.().catch(() => {})
}
export function Tree({
  list,
  focus,
  card,
}: {
  list: Fixture[]
  focus?: string
  card: (f: Fixture) => ReactNode
}) {
  const [zoom, scale] = useState(1),
    ref = useRef<HTMLDivElement>(null)
  const cols = [...new Set(list.map((f) => f.col))]
  const positions = new Map<string, number[]>()
  const height = Math.max(...cols.map((c) => list.filter((f) => f.col === c).length)) * 240,
    width = cols.length * 310
  for (const c of cols) {
    const fs = list.filter((f) => f.col === c)
    fs.forEach((f, i) => positions.set(f.id, [cols.indexOf(c) * 310, ((i + 0.5) * height) / fs.length]))
  }
  return (
    <>
      <div className="row">
        <button onClick={() => scale(Math.max(0.4, zoom - 0.2))}>−</button>
        <button onClick={() => scale(Math.min(2, zoom + 0.2))}>+</button>
        <button
          onClick={() =>
            ref.current?.querySelector('.focus')?.scrollIntoView({ block: 'center', inline: 'center' })
          }
        >
          Aktuell
        </button>
        <button onClick={full}>Vollbild</button>
      </div>
      <div className="tree" ref={ref}>
        <div style={{ width: width * zoom, height: height * zoom }}>
          <div className="canvas" style={{ width, height, transform: 'scale(' + zoom + ')' }}>
            <svg width={width} height={height}>
              {list.flatMap((f) =>
                f.from.map((id) => {
                  const [x, y] = positions.get(id)!,
                    [u, v] = positions.get(f.id)!
                  return (
                    <path
                      key={id + f.id}
                      d={`M${x + 260} ${y} H${x + 283} V${v} H${u}`}
                      fill="none"
                      stroke="#38bc87"
                      strokeWidth="2"
                    />
                  )
                }),
              )}
            </svg>
            {list.map((f) => {
              const [left, top] = positions.get(f.id)!
              return (
                <div
                  key={f.id}
                  className={focus === f.id ? 'focus' : ''}
                  style={{
                    position: 'absolute',
                    left,
                    top: top - 111,
                    width: 260,
                    maxHeight: 225,
                    overflow: 'auto',
                  }}
                >
                  {card(f)}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </>
  )
}
export function Table({ rows }: { rows: object[] }) {
  return (
    <div className="table">
      <table>
        <thead>
          <tr>
            {Object.keys(rows[0] || {}).map((k) => (
              <th key={k}>{k}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {Object.values(r).map((v, j) => (
                <td key={j} data-title={Object.keys(r)[j]}>
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
export function Standings({ t, p }: { t: Cup; p: ReturnType<typeof plan> }) {
  return (
    <>
      {p.tables.map((g) => (
        <div key={g.name}>
          <h3>{g.name}</h3>
          <Table
            rows={g.rows.map((r, i) => ({
              Rang: i + 1,
              Spieler: display(t, r.id),
              Punkte: r.pts,
              S: r.wins,
              N: r.lost,
              Legs: r.plus + ' : ' + r.minus,
              Differenz: r.plus - r.minus,
              ...(t.mode === 4 ? { Buchholz: r.bh } : {}),
            }))}
          />
        </div>
      ))}
      {p.winner && (
        <>
          <h3>Endplatzierung</h3>
          {p.ranking.map((id, i) => (
            <p key={id}>
              {p.tiedThird && i === 3 ? 3 : i + 1}. {display(t, id)}
            </p>
          ))}
        </>
      )}
    </>
  )
}
export function Podium({ t, p }: { t: Cup; p: ReturnType<typeof plan> }) {
  const games = p.list.flatMap((f) => (f.score ? [f.score] : [])),
    rows = report(t, games)
  return (
    <section className="podium">
      <Trophy size={48} color="var(--green)" />
      <small>TURNIERSIEG</small>
      <h1>{display(t, p.winner)}</h1>
      <p>
        2. {display(t, p.ranking[1])}{' '}
        {p.ranking[2] && !p.tiedThird && ' · 3. ' + display(t, p.ranking[2])}
      </p>
      <p>
        {games.filter((g) => g.game).length} gespielte Matches · {duration(t.end - t.started)}
      </p>
      {(['Average', 'Checkout', '180', 'Bestes Leg'] as const).map((k) => {
        const sorted = rows
          .filter((r) => Number(r[k]) > 0)
          .sort((a, b) => (Number(b[k]) - Number(a[k])) * (k === 'Bestes Leg' ? -1 : 1))
        return (
          <p key={k}>
            {k} ·{' '}
            {sorted.length
              ? sorted
                  .filter((x) => x[k] === sorted[0][k])
                  .map((x) => x.Spieler)
                  .join(', ') +
                ' · ' +
                sorted[0][k]
              : '–'}
          </p>
        )
      })}
    </section>
  )
}
export function Spectator({
  t,
  p,
  next,
  close,
}: {
  t: Cup
  p: ReturnType<typeof plan>
  next?: Fixture
  close: () => void
}) {
  const m = t.active?.game,
    r = m && replay(m)
  return (
    <div className="audience">
      <div className="row">
        <button onClick={close}>Zurück</button>
        <button onClick={full}>Vollbild</button>
      </div>
      <h2>
        {t.name} · {p.list.filter((f) => f.score).length} / {p.list.filter((f) => !f.bye).length}
      </h2>
      {r && m && (
        <>
          <div className="duel">
            {r.players.map((x, i) => (
              <div key={i} className={i === r.current.who ? 'active' : ''}>
                <h2>
                  {i === r.current.who ? '▶ ' : ''}
                  {x.name}
                </h2>
                <strong>{x.rest}</strong>
                <p>
                  {x.stats.sets} Sets · {x.stats.legs} Legs · Ø {avg(x.stats)}
                </p>
              </div>
            ))}
          </div>
          <h2>
            {r.current.items.map((x) => x.field).join(' · ')} Σ {r.current.score} · Checkout{' '}
            {checkout(r.active.rest, 3 - r.current.darts, m.config, r.active.open)?.join(' → ') || '–'}
          </h2>
        </>
      )}
      {next && (
        <h2>
          Danach · {display(t, next.a)} – {display(t, next.b)}
        </h2>
      )}
    </div>
  )
}
