import { useEffect, useRef, useState } from 'react'
import { Game, type Props } from '../main'
import { uuid } from '../game'
import { target, create, display, formats, stages, type Cup, type Result } from './model'
import { plan, type Fixture } from './engine'
import { begin, imported, revise, score, settle } from './state'
import { all, persist } from './storage'
import { Wizard } from './Wizard'
import { download, duration, report, results } from './report'
import { Podium, Standings, Table, Tree, Spectator } from './Views'
import { cameraWarm, release } from '../camera'
import './cup.css'
const tabs = [
  'Übersicht',
  'Turnierbaum',
  'Spielplan',
  'Live-Tabelle',
  'Statistiken',
  'Ergebnisse',
  'Verwaltung',
]
export function Cups(props: Props & { home: () => void }) {
  const [cups, set] = useState<Cup[]>([]),
    [id, open] = useState(''),
    [draft, edit] = useState<Cup>(),
    [view, tab] = useState(0),
    [playing, show] = useState(false),
    [tv, watch] = useState(false),
    [error, fail] = useState('')
  const [saving, lock] = useState(false)
  const busy = useRef(false),
    channel = useRef<BroadcastChannel | null>(null)
  useEffect(() => {
    const hidden = () => {
      if (document.hidden) release()
    }
    document.addEventListener('visibilitychange', hidden)
    const load = () =>
      all()
        .then(set)
        .catch(() => fail('Lokaler Turnierspeicher nicht verfügbar'))
    void load()
    if (window.BroadcastChannel) {
      channel.current = new BroadcastChannel('cup')
      channel.current.onmessage = () => {
        show(false)
        void load()
      }
    }
    return () => {
      document.removeEventListener('visibilitychange', hidden)
      release()
      channel.current?.close()
    }
  }, [])
  const t = cups.find((x) => x.id === id)
  async function save(c: Cup, action = '', play = false) {
    if (busy.current) return
    busy.current = true
    lock(true)
    try {
      const next = await persist(c, action)
      set((old) => [...(action === 'delete' ? [] : [next]), ...old.filter((x) => x.id !== c.id)])
      open(action === 'delete' ? '' : next.id)
      edit(undefined)
      show(play && !!next.active)
      fail('')
      if (!play) {
        tab(0)
        window.scrollTo(0, 0)
      }
      channel.current?.postMessage(next.id)
    } catch (e) {
      show(false)
      fail((e as Error).message)
    } finally {
      busy.current = false
      lock(false)
    }
  }
  const back = () => {
    release()
    open('')
    tab(0)
    edit(undefined)
    window.scrollTo(0, 0)
  }
  const warning = error && (
    <p role="alert" className="error">
      {error}
    </p>
  )
  if (draft)
    return (
      <main className="cup">
        {warning}
        <Wizard initial={draft} cancel={back} start={save} />
      </main>
    )
  if (!t)
    return (
      <main className="cup library">
        <header>
          <button onClick={props.home}>‹ Start</button>
          <h2>Turniere</h2>
        </header>
        {warning}
        <section className="hero">
          <div className="kicker">2 – 32 Spieler</div>
          <h1>Turniere</h1>
          <button className="primary" onClick={() => edit(create())}>
            + Neues Turnier
          </button>
        </section>
        <label>
          Turnier importieren · JSON
          <input
            type="file"
            accept=".json"
            onChange={async (e) => {
              const file = e.target.files?.[0]
              if (file)
                try {
                  await save(imported(await file.text()))
                } catch {
                  fail('Ungültiger oder beschädigter Turnierstand')
                }
            }}
          />
        </label>
        <h3>Gespeicherte Turniere</h3>
        {['Läuft', 'Pause', 'Beendet', 'Archiv', 'Abgebrochen'].map((status) => (
          <div key={status}>
            {status === 'Beendet' && <h3>Abgeschlossene Turniere · Historie</h3>}
            {cups
              .filter((x) => x.status === status)
              .map((x) => (
                <section className="panel" key={x.id}>
                  <small>
                    {status} · {new Date(x.started).toLocaleDateString('de')} · {formats[x.mode]}
                  </small>
                  <h2>{x.name}</h2>
                  <div className="row">
                    <button
                      onClick={() => {
                        open(x.id)
                        window.scrollTo(0, 0)
                      }}
                    >
                      {x.active ? 'Fortsetzen' : 'Öffnen'}
                    </button>
                    <button
                      onClick={() => {
                        open(x.id)
                        tab(4)
                      }}
                    >
                      Statistiken
                    </button>
                  </div>
                </section>
              ))}
          </div>
        ))}
      </main>
    )
  const p = plan(t),
    active = t.active,
    running = t.status === 'Läuft',
    next =
      p.ready.find((f) => !active || ![active.a, active.b].some((x) => f.a === x || f.b === x)) ||
      p.ready.find((f) => f.id !== active?.key)
  const games = p.list.flatMap((f) => (f.score ? [f.score] : [])),
    stats = playing ? [] : report(t, games, p.winner ? p.ranking : [], p.tiedThird),
    played = games.filter((g) => g.game),
    remaining = p.list.filter((f) => !f.score && !f.bye).length
  const name = (id: string) => display(t, id)
  const title = (f: { a: string; b: string }) => name(f.a) + ' – ' + name(f.b)
  function resume() {
    if (!active || !t) return
    const { pausedAt, game } = active
    if (pausedAt)
      void save(
        {
          ...t,
          active: {
            ...active,
            pausedAt: undefined,
            game: { ...game, time: game.time + Math.max(0, Date.now() - pausedAt) },
          },
        },
        '',
        true,
      )
    else void save(t, '', true)
  }
  function start(f: Fixture) {
    if (!t || busy.current || active) return
    const r = t.rules[f.stage] || t.rules[0]
    let first = r.first === 'Zufällig' ? Math.floor(Math.random() * 2) : 0
    if (['Manuell', 'Ausbullen'].includes(r.first))
      first = confirm(r.first + ' · Beginnt ' + name(f.a) + '? Abbrechen für ' + name(f.b)) ? 0 : 1
    void save(begin(t, f, first, props.board.full, Date.now(), uuid()), '', true)
  }
  function admin(c: Cup) {
    if (c.active)
      c = {
        ...c,
        active: {
          ...c.active,
          game: {
            ...c.active.game,
            config: { ...c.active.game.config, names: [display(c, c.active.a), display(c, c.active.b)] },
          },
        },
      }
    void save(c, 'admin')
  }
  function duplicate() {
    if (t)
      edit({
        ...t,
        id: uuid(),
        revision: 0,
        started: 0,
        end: 0,
        out: [],
        scores: {},
        active: undefined,
        status: 'Entwurf',
      })
  }
  function change(f: Fixture, r?: Result) {
    if (!t || (active && active.key !== f.id)) return
    const { next, affected } = revise({ ...t, active: undefined }, f.id, r)
    const names = affected.map((k) => k + ' · ' + title(t.scores[k]))
    if (
      confirm(
        title(f) +
          ' ändern? Betroffene Folgeergebnisse werden zurückgesetzt: ' +
          (names.join(', ') || 'keine'),
      )
    )
      admin(settle(next, Date.now()))
  }
  function withdraw(id: string) {
    if (!t) return
    const { next, affected } = revise({ ...t, out: [...t.out, id] }, 'withdraw')
    if (
      !affected.length ||
      confirm(
        'Betroffene Ergebnisse zurücksetzen? ' + affected.map((k) => title(t.scores[k])).join(', '),
      )
    )
      admin(settle(next, Date.now()))
  }
  function correct(f: Fixture) {
    const l = prompt('Legs für ' + title(f) + ' (z. B. 3:1)', f.score?.l.join(':'))
      ?.split(':')
      .map(Number)
    if (!l) return
    const s = (t!.rules[f.stage] || t!.rules[0]).kind.endsWith('Sets')
      ? prompt('Sets', f.score?.s.join(':'))?.split(':').map(Number)
      : [0, 0]
    if (!s) return
    const rule = t!.rules[f.stage] || t!.rules[0],
      isSets = rule.kind.endsWith('Sets'),
      pair = isSets ? s : l
    if (
      l.length !== 2 ||
      s.length !== 2 ||
      [...l, ...s].some((x) => !Number.isInteger(x) || x < 0) ||
      pair[0] === pair[1] ||
      (isSets &&
        (Math.max(...s) !== target(rule) ||
          s.some(
            (v, i) =>
              l[i] < v * rule.legs || (!rule.lead && l[i] > v * rule.legs + s[1 - i] * (rule.legs - 1)),
          ))) ||
      (!isSets &&
        rule.lead &&
        (Math.max(...l) < target(rule) ||
          (rule.cap > 0 && Math.max(...l) > rule.cap) ||
          (Math.abs(l[0] - l[1]) < 2 && Math.max(...l) !== rule.cap) ||
          (Math.max(...l) > target(rule) && Math.abs(l[0] - l[1]) > 2))) ||
      (!isSets && !rule.lead && Math.max(...l) !== target(rule))
    )
      return alert('Ungültiges Ergebnis')
    change(f, { a: f.a, b: f.b, l, s: isSets ? s : [0, 0], w: pair[0] > pair[1] ? f.a : f.b, ms: 0 })
  }
  function walk(f: Fixture, loser: string) {
    change(f, { a: f.a, b: f.b, l: [0, 0], s: [0, 0], w: loser === f.a ? f.b : f.a, ms: 0, walk: true })
  }
  function card(f: Fixture) {
    const r = f.score,
      live = f.id === active?.key
    return (
      <article key={f.id} className={'fixture ' + (live ? 'live' : '')}>
        <small>
          {f.label} ·{' '}
          {live
            ? 'Aktiv'
            : r
              ? r.walk
                ? 'Kampflos'
                : 'Beendet'
              : f.bye
                ? 'Freilos'
                : f.a === '?' || f.b === '?'
                  ? 'Wartet auf Vorrunde'
                  : !running
                    ? 'Gesperrt'
                    : active
                      ? 'Board belegt'
                      : 'Bereit'}
        </small>
        {[f.a, f.b].map((x, i) => (
          <div key={i} className={r?.w === x ? 'active' : ''}>
            <b>
              {r?.w === x ? '✓ ' : ''}
              {name(x)}
            </b>
            {r && (
              <span>
                {r.l[i]} L · {r.s[i]} S
              </span>
            )}
          </div>
        ))}
        {running && live && <button onClick={resume}>MATCH FORTSETZEN</button>}
        {running && !active && p.ready.includes(f) && (
          <button onClick={() => start(f)}>MATCH STARTEN</button>
        )}
        {view === 5 && r && (
          <>
            <small>{duration(r.ms)}</small>
            <Table rows={report(t!, [r]).filter((x) => [name(f.a), name(f.b)].includes(x.Spieler))} />
          </>
        )}
        {view === 6 && !f.bye && f.a !== '?' && f.b !== '?' && (!active || live) && (
          <>
            {r && <button onClick={() => correct(f)}>Ergebnis korrigieren</button>}
            {(r || live) && <button onClick={() => change(f)}>Neu ansetzen</button>}
            {!r &&
              [f.a, f.b].map((x) => (
                <button key={x} onClick={() => walk(f, x)}>
                  Aufgabe · {name(x)}
                </button>
              ))}
          </>
        )}
      </article>
    )
  }
  if (tv) return <Spectator t={t} p={p} next={next} close={() => watch(false)} />
  if (playing && active && running)
    return (
      <div inert={saving}>
        <Game
          key={active.game.id}
          {...props}
          cup
          data={{ ...props.data, game: active.game }}
          home={() => {
            void save({ ...t, active: { ...active, pausedAt: Date.now() } })
          }}
          start={() => {
            if (confirm('Match neu beginnen?'))
              admin({
                ...t,
                active: {
                  ...active,
                  game: { ...active.game, id: uuid(), time: Date.now(), events: [] },
                },
              })
          }}
          update={(patch) => {
            if (patch.game) {
              const updated = score(t, patch.game, Date.now())
              void save(updated, updated.active ? '' : 'admin', !!updated.active)
            } else props.update(patch)
          }}
        />
      </div>
    )
  const last = Object.values(t.scores).at(-1)
  const future =
    t.mode === 4
      ? Math.max(0, Math.floor(t.players.length / 2) * t.rounds - games.length)
      : remaining + (t.mode === 3 && !p.list.some((x) => x.id.startsWith('W')) ? t.groups * t.q - 1 : 0)
  return (
    <main className={view === 1 ? 'cup bracket' : 'cup'}>
      <header>
        <button onClick={back}>‹ Turniere</button>
        <button onClick={() => watch(true)}>Zuschauer</button>
      </header>
      {warning}
      {props.data.settings.mode !== 'Manuell' && cameraWarm() && (
        <small>
          Die Kamera kann zwischen Matches 90 Sekunden aktiv bleiben.{' '}
          <button
            onClick={() => {
              release()
              props.settings({ mode: 'Manuell' })
            }}
          >
            Kamera stoppen
          </button>
        </small>
      )}
      <div className="kicker">
        {running ? 'Turnier läuft' : t.status} · {formats[t.mode]}
      </div>
      <h1>{t.name}</h1>
      {view === 0 && p.winner && (
        <>
          <Podium t={t} p={p} />
          <div className="row">
            <button onClick={duplicate}>Revanche</button>
            <button onClick={() => edit(create())}>Neues Turnier</button>
            <button onClick={props.home}>Start</button>
          </div>
        </>
      )}
      {running && view !== 1 && (
        <section className="panel current">
          <small>
            {games.length} gewertet · {future} offen{' '}
            {played.length > 0 && remaining > 0
              ? ' · Rest geschätzt ' +
                duration((played.reduce((n, g) => n + g.ms, 0) / played.length) * future)
              : ''}
          </small>
          {last && (
            <p>
              Zuletzt · {title(last)} · {last.l.join(':')} Legs · {name(last.w)} gewinnt
            </p>
          )}
          {active ? (
            <>
              <h2>{title(active)}</h2>
              <button className="primary" onClick={resume}>
                MATCH FORTSETZEN
              </button>
            </>
          ) : (
            next && (
              <>
                <h2>{title(next)}</h2>
                <button className="primary" onClick={() => start(next)}>
                  {last ? 'NÄCHSTES MATCH STARTEN' : 'MATCH STARTEN'}
                </button>
              </>
            )
          )}
          {(active ? next : p.ready[1]) && (
            <small>Danach · {title((active ? next : p.ready[1])!)}</small>
          )}
        </section>
      )}
      {t.status === 'Pause' && (
        <button className="primary" onClick={() => admin({ ...t, status: 'Läuft' })}>
          Turnier fortsetzen
        </button>
      )}
      <div className="switches">
        {tabs.map((x, i) => (
          <button key={x} className={view === i ? 'selected' : ''} onClick={() => tab(i)}>
            {x}
          </button>
        ))}
      </div>
      {view === 0 && (
        <>
          <Standings t={t} p={p} />
          <h3>{p.winner ? 'Turnierstatistik' : 'Bereit und wartend'}</h3>
          <div className="fixtures">
            {p.list
              .filter((f) => !f.score && !f.bye)
              .slice(0, 12)
              .map(card)}
          </div>
          {p.winner && <Table rows={stats} />}
        </>
      )}
      {view === 1 && <Tree list={p.list} card={card} focus={active?.key || next?.id} />}
      {view === 2 && <div className="fixtures">{p.list.map(card)}</div>}
      {view === 3 && (
        <>
          <Standings t={t} p={p} />
          {!p.tables.length && !p.winner && <Table rows={stats} />}
        </>
      )}
      {view === 4 && <Table rows={stats} />}
      {view === 5 && p.list.filter((f) => f.score).map(card)}
      {view === 6 && (
        <>
          <h3>Administration</h3>
          {running && (
            <button
              onClick={() =>
                admin({
                  ...t,
                  status: 'Pause',
                  active: active ? { ...active, pausedAt: active.pausedAt || Date.now() } : undefined,
                })
              }
            >
              Turnier pausieren
            </button>
          )}
          <button
            onClick={() => {
              if (
                confirm(
                  'Vorherigen Verwaltungsstand laden? Spätere Änderungen einschließlich Würfen werden zurückgesetzt.',
                )
              )
                void save(t, 'undo')
            }}
          >
            Letzte Verwaltung rückgängig
          </button>
          <button
            onClick={() => {
              if (confirm('Vorherigen Speicherstand laden?')) void save(t, 'restore')
            }}
          >
            Sicherung wiederherstellen
          </button>
          <button onClick={duplicate}>Duplizieren</button>
          {['Abgebrochen', 'Archiv', 'delete'].map((status, i) => (
            <button
              key={status}
              onClick={() => {
                if (confirm('Wirklich durchführen?'))
                  void save({ ...t, status }, i === 2 ? 'delete' : 'admin')
              }}
            >
              {['Turnier abbrechen', 'Archivieren', 'Löschen'][i]}
            </button>
          ))}
          {Object.entries(t.rules).map(([k, r]) => (
            <p key={k}>
              {stages[+k]} · {r.start} · {r.entry} In · {r.out} Out · {r.kind} {r.count}
            </p>
          ))}
          <h3>Spieler</h3>
          {t.players.map((x) => (
            <div className="row" key={x.id}>
              <button
                onClick={() => {
                  const n = prompt('Anzeigename', name(x.id))
                  if (n?.trim())
                    admin({
                      ...t,
                      players: t.players.map((y) => (x === y ? { ...x, name: n.trim(), nick: '' } : y)),
                    })
                }}
              >
                {name(x.id)} ✎
              </button>
              <button
                disabled={!!active || t.out.includes(x.id) || !running}
                onClick={() => {
                  if (confirm(name(x.id) + ' ausscheiden lassen und offene Spiele kampflos werten?'))
                    withdraw(x.id)
                }}
              >
                Ausscheiden
              </button>
            </div>
          ))}
          <h3>Begegnungen</h3>
          {p.list.map(card)}
        </>
      )}
      <div className="switches">
        <button onClick={() => download(t, 'Sicherung')}>JSON speichern</button>
        <button onClick={() => download(t, 'Ergebnisse', results(t, p.list))}>Ergebnisse CSV</button>
        <button onClick={() => download(t, 'Statistik', stats)}>Statistik CSV</button>
        <button onClick={() => print()}>Drucken / PDF</button>
      </div>
    </main>
  )
}
