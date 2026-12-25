import { useState } from 'react'
import { type Board, order, polar, hit } from './geometry'
import { fields, numbers, route, finish, value, type Config, type Entry } from './game'
export function Disk({
  board,
  onHit,
  guide,
}: {
  board: Board
  onHit?: (s: string) => void
  guide?: number
}) {
  const [a, b, c, d, e, f] = board.r
  const pt = (i: number, r: number) => {
    const p = polar(i, r)
    return p.x + ' ' + p.y
  }
  const g = polar(guide ?? 0, guide === -1 ? 0 : f)
  return (
    <svg
      className="disk"
      viewBox={[-1.2 * f, -1.2 * f, 2.4 * f, 2.4 * f].join(' ')}
      onClick={(ev) => {
        const m = ev.currentTarget.getScreenCTM()
        if (m && onHit)
          onHit(hit(new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m.inverse()), board).field)
      }}
    >
      <circle r={1.2 * f} fill="#090b0d" />
      {order.map((n, i) => {
        const start = i * 18 - 9,
          end = start + 18,
          pos = polar(i * 18, 1.1 * f)
        return (
          <g key={n}>
            {[f, e, d, c].map((r, j) => (
              <path
                key={r}
                d={`M0 0 L${pt(start, r)} A${r} ${r} 0 0 1 ${pt(end, r)}Z`}
                fill={j % 2 ? (i % 2 ? '#f0e2c6' : '#191b20') : i % 2 ? '#058961' : '#dc3644'}
                stroke="#aaa"
                strokeWidth=".55"
              />
            ))}
            <text
              x={pos.x}
              y={pos.y}
              fill="white"
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={f * 0.114}
              fontWeight="700"
            >
              {n}
            </text>
          </g>
        )
      })}
      <circle r={b} fill="#058961" />
      <circle r={a} fill="#dc3644" />
      {guide !== undefined && (
        <circle cx={g.x} cy={g.y} r={f * 0.09} stroke="#ffff34" strokeWidth={f * 0.045} fill="none" />
      )}
    </svg>
  )
}
export type Action = Omit<Entry, 'id'>
export function Input({
  board,
  c,
  rest,
  open,
  allowSum,
  send,
  initial = 'Felder',
}: {
  board: Board
  c: Config
  rest: number
  open: boolean
  allowSum: boolean
  send: (a: Action) => void
  initial?: string
}) {
  const [tab, set] = useState(initial),
    [mult, choose] = useState('S'),
    [sum, type] = useState(''),
    [count, num] = useState(3),
    [last, select] = useState('')
  const field = (field: string) => {
    send({ field })
    choose('S')
  }
  const close = !!c.start && rest === +sum
  const valid = sum !== '' && !!route(+sum, count, c, open, false)
  const options =
    close && valid ? fields.filter((f) => f !== '0' && route(rest, count, c, open, finish(f, c), f)) : []
  return (
    <section className="entry">
      <div className="tabs">
        {['Felder', 'Scheibe', ...(allowSum ? ['Summe'] : [])].map((t) => (
          <button key={t} className={tab === t ? 'selected' : ''} onClick={() => set(t)}>
            {t}
          </button>
        ))}
      </div>
      {tab === 'Summe' && allowSum ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (valid && (!close || options.includes(last))) {
              send({ total: +sum, count, last: close ? last : undefined })
              type('')
              select('')
              num(3)
            }
          }}
        >
          <label>
            Aufnahmesumme{' '}
            {c.doubleIn && !open
              ? c.master
                ? 'ab dem ersten Doppel oder Triple'
                : 'ab dem ersten Doppel'
              : ''}
            <input
              required
              type="number"
              inputMode="numeric"
              min="0"
              max="180"
              value={sum}
              onChange={(e) => {
                type(e.target.value)
                select('')
              }}
            />
          </label>
          <label>
            Geworfene Darts
            <select
              value={count}
              onChange={(e) => {
                num(+e.target.value)
                select('')
              }}
            >
              {[1, 2, 3].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          {!valid && sum !== '' && (
            <p className="error">Diese Summe ist mit {count} Dart(s) nicht möglich.</p>
          )}
          {valid && close && (
            <label>
              Abschlussfeld
              <select required value={last} onChange={(e) => select(e.target.value)}>
                <option value="">Feld bestätigen</option>
                {options.map((f) => (
                  <option key={f} value={f}>
                    {f}
                    {finish(f, c) ? '' : ' · Bust'}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button className="primary" disabled={!valid || (close && !last)}>
            {close && last
              ? finish(last, c)
                ? 'Checkout bestätigen'
                : 'Bust bestätigen'
              : 'Aufnahme buchen'}
          </button>
        </form>
      ) : tab === 'Scheibe' ? (
        <>
          <Disk board={board} onHit={field} />
          <small>Eintrittsstelle antippen · Außenbereich zählt als Fehlwurf</small>
        </>
      ) : (
        <>
          <div className="row">
            {['Single', 'Double', 'Triple'].map((s) => (
              <button key={s} onClick={() => choose(s[0])} className={mult === s[0] ? 'selected' : ''}>
                {s}
              </button>
            ))}
          </div>
          <div className="pad">
            {numbers.map((n) => (
              <button key={n} onClick={() => field(mult + n)}>
                {mult !== 'S' ? mult : ''}
                {n}
              </button>
            ))}
          </div>
          <div className="row">
            <button onClick={() => field('25')}>Bull {value('25', board.full)}</button>
            <button onClick={() => field('Bull')}>Bullseye 50</button>
            <button onClick={() => field('0')}>Fehlwurf</button>
          </div>
        </>
      )}
    </section>
  )
}
