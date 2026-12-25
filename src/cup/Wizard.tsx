import { useState } from 'react'
import {
  criteria,
  formats,
  person,
  stages,
  validate,
  display,
  type Rule,
  type Cup,
  type Player,
} from './model'
import { plan } from './engine'
export const profilesKey = 'dartvision.players'
function shuffle<T>(a: T[]) {
  const result = a.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}
function Rules({ t, patch }: { t: Cup; patch: (p: Partial<Cup>) => void }) {
  const [phase, choose] = useState(0)
  const r = t.rules[phase] || t.rules[0]
  function set(p: Partial<Rule>) {
    patch({ rules: { ...t.rules, [phase]: { ...r, ...p } } })
  }
  function number(label: string, n: number, change: (v: number) => void) {
    return (
      <label>
        {label}
        <input type="number" value={n} onChange={(e) => change(+e.target.value)} />
      </label>
    )
  }
  function select(label: string, k: 'kind' | 'entry' | 'out' | 'first', values: string[]) {
    return (
      <label>
        {label}
        <select value={r[k]} onChange={(e) => set({ [k]: e.target.value })}>
          {values.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
    )
  }
  return (
    <>
      {(t.mode === 0 || t.mode === 3) && (
        <label className="check">
          Platz 3 ab vier K.-o.-Spielern
          <input type="checkbox" checked={t.third} onChange={() => patch({ third: !t.third })} />
        </label>
      )}
      {t.mode === 1 && (
        <label className="check">
          Grand Final Reset
          <input type="checkbox" checked={t.reset} onChange={() => patch({ reset: !t.reset })} />
        </label>
      )}
      {t.mode === 3 && (
        <div className="row">
          {number('Gruppen', t.groups, (groups) => patch({ groups }))}
          {number('Weiter je Gruppe', t.q, (q) => patch({ q }))}
        </div>
      )}
      {t.mode === 4 && number('Runden', t.rounds, (rounds) => patch({ rounds }))}
      {t.mode >= 2 && (
        <>
          <div className="row">
            {number('Punkte pro Sieg', t.win, (win) => patch({ win }))}
            {number('Niederlage', t.loss, (loss) => patch({ loss }))}
          </div>
          {t.mode !== 4 && (
            <>
              <label className="check">
                Hin- und Rückrunde
                <input type="checkbox" checked={t.back} onChange={() => patch({ back: !t.back })} />
              </label>
              <h3>Reihenfolge bei Gleichstand</h3>
              {criteria.map((k) => (
                <button
                  key={k}
                  onClick={() =>
                    patch({ tie: t.tie.includes(k) ? t.tie.filter((x) => x !== k) : [...t.tie, k] })
                  }
                >
                  {t.tie.includes(k) ? t.tie.indexOf(k) + 1 : '+'} · {k}
                </button>
              ))}
              <small>
                Abwählen und in der gewünschten Reihenfolge hinzufügen. Danach Entscheidungsspiel.
              </small>
            </>
          )}
        </>
      )}
      <h3>Spielregeln</h3>
      <select aria-label="Phase" value={phase} onChange={(e) => choose(+e.target.value)}>
        {stages.map((s, i) => (
          <option value={i} key={s}>
            {s}
            {t.rules[i] ? ' ✓' : ''}
          </option>
        ))}
      </select>
      {phase > 0 && (
        <button
          onClick={() => {
            const rules = { ...t.rules }
            delete rules[phase]
            patch({ rules })
          }}
        >
          Standard übernehmen
        </button>
      )}
      <div className="row">
        <label>
          Startwert
          <input
            list="starts"
            type="number"
            value={r.start}
            onChange={(e) => set({ start: +e.target.value })}
          />
          <datalist id="starts">
            {[101, 201, 301, 401, 501, 701, 901, 1001].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </datalist>
        </label>
        {select('Anwurf', 'first', ['Zufällig', 'Manuell', 'Ausbullen', 'Erster Spieler'])}
      </div>
      <div className="row">
        {select('In', 'entry', ['Straight', 'Double', 'Master'])}
        {select('Out', 'out', ['Straight', 'Double', 'Master'])}
      </div>
      {select('Format', 'kind', ['First to Legs', 'Best of Legs', 'First to Sets', 'Best of Sets'])}
      <div className="row">
        {number('Anzahl', r.count, (count) => set({ count }))}
        {r.kind.endsWith('Sets') && number('Gewinnlegs pro Set', r.legs, (legs) => set({ legs }))}
      </div>
      <label className="check">
        Zwei Legs Vorsprung
        <input type="checkbox" checked={r.lead} onChange={() => set({ lead: !r.lead })} />
      </label>
      {r.lead && number('Maximales Gewinnlegziel (0 unbegrenzt)', r.cap, (cap) => set({ cap }))}
    </>
  )
}
export function Wizard({
  initial,
  start,
  cancel,
}: {
  initial: Cup
  start: (t: Cup) => void
  cancel: () => void
}) {
  const [t, set] = useState(initial),
    [step, go] = useState(0),
    [bulk, type] = useState(''),
    [drag, grab] = useState(-1),
    [profiles, save] = useState<Player[]>(() => JSON.parse(localStorage.getItem(profilesKey) || '[]'))
  const patch = (p: Partial<Cup>) => set({ ...t, ...p })
  const players = t.players,
    reason = validate(t) || (step < 3 ? 'Spielplan noch nicht geprüft' : '')
  function move(i: number, j: number) {
    if (i < 0 || j < 0 || j >= players.length) return
    const a = players.slice()
    a.splice(j, 0, ...a.splice(i, 1))
    patch({ players: a })
  }
  function add(items: Player[]) {
    const a = players.slice()
    for (const x of items) {
      if (a.length === 32) {
        alert('Maximal 32 Spieler')
        break
      }
      if (
        a.some((p) => p.name.toLowerCase() === x.name.toLowerCase()) &&
        !confirm(x.name + ' erneut hinzufügen?')
      )
        continue
      a.push(a.some((p) => p.id === x.id) ? { ...x, id: person('').id } : x)
    }
    patch({ players: a })
    type('')
  }
  return (
    <div className="builder">
      <header>
        <button onClick={() => (step ? go(step - 1) : cancel())}>‹ Zurück</button>
        <b>{step + 1} / 5</b>
        {step < 4 && (
          <button
            disabled={step >= 2 && !!validate(t)}
            onClick={() => {
              go(step + 1)
              window.scrollTo(0, 0)
            }}
          >
            Weiter ›
          </button>
        )}
      </header>
      <h1>
        {
          [
            'Neues Turnier',
            'Spieler · ' + players.length,
            'Regeln',
            'Auslosung prüfen',
            'Startfreigabe',
          ][step]
        }
      </h1>
      {step === 0 && (
        <>
          <label>
            Turniername
            <input value={t.name} maxLength={70} onChange={(e) => patch({ name: e.target.value })} />
          </label>
          {formats.map((f, i) => (
            <button
              key={f}
              className={t.mode === i ? 'selected' : ''}
              onClick={() => patch({ mode: i })}
            >
              {f}
            </button>
          ))}
        </>
      )}
      {step === 1 && (
        <>
          <label>
            Spieler oder Gäste
            <textarea
              rows={3}
              placeholder="Namen mit Komma oder Zeilenumbruch trennen"
              value={bulk}
              onChange={(e) => type(e.target.value)}
            />
          </label>
          <button
            onClick={() =>
              add(
                bulk
                  .split(/[,\n]/)
                  .map((s) => s.trim())
                  .filter(Boolean)
                  .map(person),
              )
            }
            disabled={!bulk.trim()}
          >
            Spieler hinzufügen
          </button>
          {profiles.length > 0 && (
            <details>
              <summary>Lokale Profile</summary>
              {profiles.map((p) => (
                <button key={p.id} onClick={() => add([p])}>
                  {p.name}
                </button>
              ))}
            </details>
          )}
          {t.mode === 3 && <p>Gruppen wechseln der Reihe nach. Zum Umgruppieren Reihenfolge ändern.</p>}
          {players.map((x, i) => {
            function edit(p: Partial<Player>) {
              patch({ players: players.map((a) => (a === x ? { ...a, ...p } : a)) })
            }
            return (
              <div
                className="panel"
                draggable
                onDragStart={() => grab(i)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => move(drag, i)}
                key={x.id}
              >
                <div className="row">
                  <b style={{ color: x.color }}>
                    {i + 1} ·{' '}
                    {x.name
                      .split(/\s+/)
                      .map((w) => w[0])
                      .join('')
                      .slice(0, 2)
                      .toUpperCase()}{' '}
                    {t.mode === 3 ? String.fromCharCode(65 + (i % t.groups)) : ''}
                  </b>
                  <button aria-label="Hoch" disabled={!i} onClick={() => move(i, i - 1)}>
                    ↑
                  </button>
                  <button
                    aria-label="Runter"
                    disabled={i === players.length - 1}
                    onClick={() => move(i, i + 1)}
                  >
                    ↓
                  </button>
                  <button
                    aria-label="Entfernen"
                    onClick={() => patch({ players: players.filter((a) => a !== x) })}
                  >
                    ×
                  </button>
                </div>
                <input
                  aria-label="Name"
                  value={x.name}
                  onChange={(e) => edit({ name: e.target.value })}
                />
                <details>
                  <summary>Profil bearbeiten</summary>
                  <input
                    aria-label="Spitzname"
                    placeholder="Spitzname"
                    value={x.nick}
                    onChange={(e) => edit({ nick: e.target.value })}
                  />
                  <input
                    aria-label="Farbe"
                    type="color"
                    value={x.color}
                    onChange={(e) => edit({ color: e.target.value })}
                  />
                  <button
                    onClick={() => {
                      const a = [...profiles.filter((p) => p.id !== x.id), x]
                      save(a)
                      localStorage.setItem(profilesKey, JSON.stringify(a))
                      alert('Profil gespeichert')
                    }}
                  >
                    Profil speichern
                  </button>
                </details>
              </div>
            )
          })}
        </>
      )}
      {step === 2 && <Rules t={t} patch={patch} />}
      {step >= 3 && !reason && (
        <>
          <h2>{t.name}</h2>
          <p>
            {formats[t.mode]} · {players.length} Spieler · {t.rules[0].start}
          </p>
          <button
            onClick={() => {
              patch({ players: shuffle(players) })
              go(3)
            }}
          >
            Zufällig auslosen
          </button>
          <button onClick={() => go(1)}>Setzliste bearbeiten</button>
          {plan(t).list.map((f) => (
            <p key={f.id}>
              {f.label} · {display(t, f.a)} – {display(t, f.b)}
            </p>
          ))}
        </>
      )}
      <footer>
        {reason && <small>{reason}</small>}
        <button
          disabled={!!reason}
          className="primary"
          onClick={() => start({ ...t, status: 'Läuft', started: Date.now() })}
        >
          TURNIER STARTEN
        </button>
      </footer>
    </div>
  )
}
