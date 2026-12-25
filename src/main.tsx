import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BarChart3,
  Camera,
  ChevronRight,
  Expand,
  Flag,
  Focus,
  Home,
  Maximize2,
  Menu,
  Minimize2,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Settings2,
  Target,
  Trash2,
  Trophy,
  Undo2,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import '@fontsource-variable/inter/index.css'
import '@fontsource/barlow-condensed/latin-800-italic.css'
import '@fontsource/barlow-condensed/latin-700.css'
import { read, save, key, changeData, type Data, type Settings, type Mode } from './store'
import { avg, checkout, replay, undo, uuid, type Match, type Config, type Stats } from './game'
import { Input, type Action } from './Board'
import { steel, type Board } from './geometry'
import { Studio, type Change } from './Studio'
import { Preferences, StatsList, announce } from './extras'
import './style.css'
import { Cups } from './cup/Cups'

export function Icon({
  title,
  click,
  children,
  disabled = false,
}: {
  title: string
  click: () => void
  children: ReactNode
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      aria-label={title}
      title={title}
      className="icon"
      disabled={disabled}
      onClick={click}
    >
      {children}
    </button>
  )
}
export function Sheet({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog ref={ref} onCancel={close}>
      <header>
        <h2>{title}</h2>
        <Icon title="Schließen" click={close}>
          <X />
        </Icon>
      </header>
      {children}
    </dialog>
  )
}
function Setup({ initial, start }: { initial: Config; start: (c: Config) => void }) {
  const [c, set] = useState({ ...initial, start: initial.start || 501 })
  const [custom, show] = useState(![301, 501, 701].includes(c.start))
  const patch = (p: Partial<Config>) => set({ ...c, ...p })
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        start({ ...c, names: c.names.map((n, i) => n.trim() || 'Spieler ' + (i + 1)) })
      }}
    >
      <h3>Startpunkte</h3>
      <div className="row">
        {[301, 501, 701, 0].map((n) => (
          <button
            type="button"
            className={(custom ? !n : n === c.start) ? 'selected' : ''}
            key={n}
            onClick={() => {
              show(!n)
              if (n) patch({ start: n })
            }}
          >
            {n || 'Eigen'}
          </button>
        ))}
      </div>
      {custom && (
        <input
          aria-label="Eigener Startwert"
          required
          type="number"
          min={c.doubleIn ? 2 : c.out === 'Straight' ? 1 : 2}
          max="9999"
          value={c.start || ''}
          onChange={(e) => patch({ start: +e.target.value })}
        />
      )}
      <div className="row">
        <label>
          Einstieg
          <select value={+c.doubleIn} onChange={(e) => patch({ doubleIn: !!+e.target.value })}>
            <option value="0">Straight In</option>
            <option value="1">Double In</option>
          </select>
        </label>
        <label>
          Abschluss
          <select value={c.out} onChange={(e) => patch({ out: e.target.value as Config['out'] })}>
            {['Double', 'Master', 'Straight'].map((o) => (
              <option key={o} value={o}>
                {o} Out
              </option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Gewinnlegs
        <input
          type="number"
          required
          min="1"
          max="99"
          value={c.legs || ''}
          onChange={(e) => patch({ legs: +e.target.value })}
        />
      </label>
      <h3>Spieler · {c.names.length} / 8</h3>
      {c.names.map((name, i) => (
        <div className="row" key={i}>
          <input
            aria-label={'Spieler ' + (i + 1)}
            value={name}
            onFocus={(e) => e.target.select()}
            maxLength={24}
            onChange={(e) => patch({ names: c.names.map((n, j) => (j === i ? e.target.value : n)) })}
          />
          {i > 0 && (
            <Icon
              title="Nach oben"
              click={() => {
                const names = c.names.slice()
                names.splice(i - 1, 0, ...names.splice(i, 1))
                patch({ names })
              }}
            >
              <ArrowUp />
            </Icon>
          )}
          {c.names.length > 1 && (
            <Icon title="Entfernen" click={() => patch({ names: c.names.filter((_, j) => j !== i) })}>
              <Trash2 />
            </Icon>
          )}
        </div>
      ))}
      {c.names.length < 8 && (
        <button
          type="button"
          onClick={() => patch({ names: [...c.names, 'Spieler ' + (c.names.length + 1)] })}
        >
          <Plus />
          Spieler hinzufügen
        </button>
      )}
      <button className="primary">
        <Play fill="currentColor" />
        Spiel starten
      </button>
    </form>
  )
}
type Props = {
  data: Data
  update: (d: Partial<Data>) => void
  board: Board
  settings: (p: Partial<Settings>) => void
}
export function Game({
  cup,
  data,
  update,
  board,
  settings,
  home,
  start,
}: Props & { cup?: boolean; home: () => void; start: (c: Config) => void }) {
  const m = data.game!,
    c = m.config
  const [sheet, popup] = useState(''),
    [large, reduce] = useState(false),
    [change, signal] = useState<Change>()
  const { current: t, active: p, players, previous: prev, winner, leg, log } = replay(m)
  const won = winner >= 0,
    s = data.settings
  const mode = s.mode
  const last = m.events.at(-1)
  const route = checkout(p.rest, 3 - t.darts, c, p.open)
  const editing = sheet === 'Korrigieren'
  const prior = editing ? replay(undo(m)) : { active: p, current: t }
  function apply(next: Match, back = false) {
    const state = replay(next)
    const history = data.history.filter((h) => h.id !== m.id)
    if (state.winner >= 0) history.unshift(next)
    update({ game: next, history })
    if (!back) announce(next, state, s)
    else window.speechSynthesis?.cancel()
    signal({ id: uuid(), kind: back ? 'reset' : state.current.darts === 0 ? 'remove' : 'confirm' })
    popup('')
  }
  function input(a: Action, id = uuid()) {
    const base = editing ? undo(m) : m
    if (m.events.some((e) => e.id === id) || (!editing && won)) return
    apply({ ...base, events: [...base.events, { ...a, id }] })
  }
  function switchMode(mode: Mode) {
    settings({ mode })
    popup('')
  }
  function full() {
    if (!document.fullscreenEnabled) {
      reduce(true)
      return
    }
    if (document.fullscreenElement) void document.exitFullscreen()
    else document.documentElement.requestFullscreen?.().catch(() => reduce(true))
  }
  const after = !t.darts && prev
  const undoButton = (
    <Icon title="Rückgängig" disabled={!last} click={() => apply(undo(m), true)}>
      <Undo2 />
    </Icon>
  )
  const correction = (
    <Icon title="Korrigieren" disabled={!last || last.end} click={() => popup('Korrigieren')}>
      <Pencil />
    </Icon>
  )
  return (
    <main className={large ? 'game large' : 'game'}>
      <header>
        <Icon title="Startseite" click={home}>
          <Home />
        </Icon>
        <b>
          {c.start || 'Training'} {c.start ? '· Leg ' + leg : ''}
        </b>
        <span className="grow" />
        {undoButton}
        {correction}
        <Icon title="Großanzeige" click={() => reduce(!large)}>
          {large ? <Minimize2 /> : <Maximize2 />}
        </Icon>
        <Icon title="Spielmenü" click={() => popup('Spielmenü')}>
          <Menu />
        </Icon>
      </header>
      <div className="columns">
        <div>
          {after && (
            <div className={after.bust ? 'banner error' : 'banner'}>
              {players[after.who].name} ·{' '}
              {after.bust ? 'Überworfen – Bust' : after.won ? 'Leg gewonnen' : after.score + ' Punkte'}{' '}
              {after.items.map((e) => e.field).join(' ')}
            </div>
          )}
          {won ? (
            <section className="panel">
              <Trophy size={48} color="var(--green)" />
              <h1>{players[winner].name} gewinnt!</h1>
              {mode !== 'Manuell' && <p>Darts herausziehen</p>}
              <StatsList players={players} />
              <button className="primary" onClick={() => start(c)}>
                Revanche
              </button>
              <button onClick={home}>Zur Startseite</button>
            </section>
          ) : (
            <>
              <section className="score">
                <h2>
                  <i />
                  {p.name}
                </h2>
                <strong>{p.rest}</strong>
                <div>
                  {!p.open
                    ? c.master
                      ? 'Master In'
                      : 'Double In'
                    : route
                      ? 'Checkout · ' + route.join('  →  ')
                      : 'Ø ' + avg(p.stats) + '   ·   ' + p.stats.legs + ' Legs'}
                </div>
                <div className="throws">
                  {[0, 1, 2].map((i) => (
                    <b key={i}>{t.items[i]?.field || '–'}</b>
                  ))}
                  <b>Σ {t.score}</b>
                </div>
              </section>
              {!large && (
                <div className="players">
                  {players.map((x, i) => (
                    <div key={i} className={i === t.who ? 'active' : ''}>
                      <b>{x.name}</b>
                      <small>
                        {cup && (
                          <>
                            {' '}
                            {x.stats.sets} S · {x.stats.setLegs} im Set ·{' '}
                          </>
                        )}
                        {x.stats.legs} L · Ø {avg(x.stats)}
                      </small>
                      <b>{x.rest}</b>
                    </div>
                  ))}
                </div>
              )}
              <div className="row">
                <button onClick={() => popup('Erfassung')}>
                  <Focus />
                  {mode}
                </button>
                <button onClick={() => input({ end: true })}>
                  {players.length > 1 ? 'Nächster Spieler' : 'Aufnahme beenden'}
                </button>
              </div>
            </>
          )}
        </div>
        {!won && (
          <div>
            {mode !== 'Manuell' && (
              <Studio
                cup={cup}
                {...{ board, data, update, settings, change }}
                blocked={!!sheet}
                onShot={input}
                switchManual={() => switchMode('Manuell')}
                compact={large}
              />
            )}
            {mode === 'Manuell' && !large ? (
              <Input
                board={{ ...board, full: c.full }}
                c={c}
                rest={p.rest}
                open={p.open}
                allowSum={!t.darts}
                send={input}
              />
            ) : (
              <div className="row">
                <button onClick={() => input({ field: '0' })}>Fehlwurf</button>
                <button onClick={() => popup('Eingabe')}>Manuell eingeben</button>
              </div>
            )}
          </div>
        )}
      </div>
      {sheet && (
        <Sheet title={sheet} close={() => popup('')}>
          {(editing || sheet === 'Eingabe') && (
            <Input
              c={c}
              board={{ ...board, full: c.full }}
              rest={prior.active.rest}
              open={prior.active.open}
              allowSum={!prior.current.darts}
              initial={editing && last?.total !== undefined ? 'Summe' : 'Felder'}
              send={input}
            />
          )}
          {sheet === 'Erfassung' && <Modes {...{ data, settings: switchMode }} />}
          {sheet === 'Spielmenü' && (
            <>
              <button
                onClick={() => {
                  popup('')
                  full()
                }}
              >
                <Expand />
                Vollbild
              </button>
              <button onClick={() => settings({ voice: !s.voice })}>
                {s.voice ? <Volume2 /> : <VolumeX />}Sprache {s.voice ? 'an' : 'aus'}
              </button>
              {cup && (
                <button
                  disabled={!last}
                  onClick={() => {
                    const items = t.items.length ? t.items : prev?.items || []
                    const i = m.events.findIndex((e) => e.id === items[0]?.id)
                    if (i >= 0) apply({ ...m, events: m.events.slice(0, i) }, true)
                    else apply(undo(m), true)
                  }}
                >
                  Aufnahme wiederholen
                </button>
              )}
              <button onClick={() => popup('Spielprotokoll')}>Spielprotokoll</button>
              <button
                onClick={() => {
                  if (confirm('Spiel neu starten?')) start(c)
                }}
              >
                <RotateCcw />
                Neustart
              </button>
              {cup ? (
                <button onClick={home}>Match pausieren</button>
              ) : (
                <button
                  className="error"
                  onClick={() => {
                    if (
                      confirm(
                        c.start
                          ? 'Spiel verlassen und laufenden Stand löschen?'
                          : 'Training abschließen und speichern?',
                      )
                    ) {
                      update({
                        game: undefined,
                        ...(!c.start
                          ? {
                              history: [
                                t.darts ? { ...m, events: [...m.events, { end: true, id: uuid() }] } : m,
                                ...data.history,
                              ],
                            }
                          : {}),
                      })
                      home()
                    }
                  }}
                >
                  <Flag />
                  {c.start ? 'Spiel abbrechen' : 'Training beenden'}
                </button>
              )}
            </>
          )}
          {sheet === 'Spielprotokoll' && (
            <>
              <StatsList players={players} />
              {[...log, t].reverse().map((v, i) => (
                <p key={i}>
                  {players[v.who].name} · {v.items.map((e) => e.field ?? 'Σ ' + e.total).join(' / ')} ·{' '}
                  {v.bust ? 'Bust' : v.won ? 'Leg gewonnen' : v.score + ' Punkte'}
                </p>
              ))}
            </>
          )}
        </Sheet>
      )}
    </main>
  )
}
export function Modes({ data, settings }: { data: Data; settings: (m: Mode) => void }) {
  return (
    <>
      <div className="modes">
        {(['Manuell', 'Assistiert', 'Automatik'] as const).map((m) => (
          <button
            key={m}
            className={data.settings.mode === m ? 'selected' : ''}
            disabled={m === 'Automatik' && !data.cal?.passed}
            onClick={() => settings(m)}
          >
            {m}
          </button>
        ))}
      </div>
      {!data.cal?.passed && (
        <small>Automatik nach erfolgreichem Praxistest unter „Kamera einrichten“ verfügbar.</small>
      )}
    </>
  )
}
function App() {
  const [data, set] = useState(read),
    [page, go] = useState('Start'),
    [error, fail] = useState(false)
  const s = data.settings,
    m = data.game,
    c = data.config
  const update = (patch: Partial<Data>) => {
    const d = changeData(data, patch)
    fail(!save(d))
    set(d)
  }
  const settings = (p: Partial<Settings>) => update({ settings: { ...s, ...p } })
  const board = s.soft ? s.profile : steel
  const home = () => {
    window.speechSynthesis?.cancel()
    go('Start')
  }
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [page])
  useEffect(() => {
    if (!s.wake || !navigator.wakeLock || !['Spiel', 'Kamera einrichten', 'Turniere'].includes(page))
      return
    let lock: WakeLockSentinel | undefined,
      disposed = false
    async function request() {
      if (!document.hidden)
        try {
          const next = await navigator.wakeLock.request('screen')
          if (disposed) void next.release()
          else lock = next
        } catch {}
    }
    void request()
    document.addEventListener('visibilitychange', request)
    return () => {
      disposed = true
      document.removeEventListener('visibilitychange', request)
      void lock?.release()
    }
  }, [s.wake, page])
  if (page === 'Turniere') return <Cups {...{ data, update, settings, board, home }} />
  const ended = m && replay(m).winner >= 0
  function start(config: Config) {
    if (page !== 'Spiel' && m && !ended && !confirm('Laufendes Spiel ersetzen?')) return
    const game = { id: uuid(), time: Date.now(), config: { ...config, full: board.full }, events: [] }
    update({ game, config: config.start ? config : c })
    go('Spiel')
    announce(game, replay(game), s)
  }
  const props = { data, update, settings, board }
  const nav = [
    ['Start', Home],
    ['Turniere', Trophy],
    ['Statistiken', BarChart3],
    ['Einstellungen', Settings2],
  ] as const
  return (
    <>
      {error && (
        <div role="alert" className="error">
          Lokales Speichern fehlgeschlagen. Speicherplatz prüfen.
        </div>
      )}
      {page === 'Spiel' && m ? (
        <Game key={m.id} {...props} home={home} start={start} />
      ) : (
        <main className="shell">
          <header>
            {page === 'Start' ? (
              <div className="logo">
                <img src="/logo.svg" alt="" />
                DART<span>VISION</span>
              </div>
            ) : (
              <>
                <Icon title="Zurück" click={home}>
                  <ArrowLeft />
                </Icon>
                <h2>{page}</h2>
              </>
            )}
            <span className="grow" />
            <Icon
              title="Sprachausgabe"
              click={() => {
                window.speechSynthesis?.cancel()
                settings({ voice: !s.voice })
              }}
            >
              {s.voice ? <Volume2 /> : <VolumeX />}
            </Icon>
          </header>
          {page === 'Start' && (
            <div className="dashboard">
              <section className="hero">
                <div className="kicker">
                  <i />
                  {board.name}
                </div>
                <strong>{c.start}</strong>
                <div className="sub">
                  {c.out} Out <span /> <Users size={17} />
                  {c.names.length} Spieler
                </div>
                <button className="primary" onClick={() => go('Neues Spiel')}>
                  <Play size={20} fill="currentColor" />
                  Neues Spiel
                  <ArrowRight className="right" />
                </button>
              </section>
              <div className="actions">
                {m && (
                  <button className="tile resume" onClick={() => go('Spiel')}>
                    <span>
                      <Play />
                    </span>
                    <div>
                      {ended ? 'Letztes Ergebnis' : 'Spiel fortsetzen'}
                      <small>{m.config.names.join(' · ')}</small>
                    </div>
                    <ChevronRight />
                  </button>
                )}
                <h3>Spielbereich</h3>
                <button className="tile" onClick={() => go('Kamera einrichten')}>
                  <span>
                    <Camera />
                  </span>
                  <div>
                    Kamera einrichten
                    <small>{data.cal ? 'Kalibrierung prüfen & testen' : 'Scheibe kalibrieren'}</small>
                  </div>
                  <ChevronRight />
                </button>
                <button
                  className="tile"
                  onClick={() => start({ ...c, names: c.names.slice(0, 1), start: 0, doubleIn: false })}
                >
                  <span>
                    <Target />
                  </span>
                  <div>
                    Trainingsmodus<small>Frei werfen und Punkte zählen</small>
                  </div>
                  <ChevronRight />
                </button>
                <button className="tile" onClick={() => go('Statistiken')}>
                  <span>
                    <BarChart3 />
                  </span>
                  <div>
                    Statistiken<small>Ergebnisse und Averages</small>
                  </div>
                  <ChevronRight />
                </button>
              </div>
            </div>
          )}
          {page === 'Neues Spiel' && <Setup initial={c} start={start} />}
          {page === 'Kamera einrichten' && <Studio {...props} />}
          {page === 'Statistiken' && (
            <>
              {!data.history.length && <p>Noch keine abgeschlossenen Spiele.</p>}
              {data.history.map((h) => (
                <details key={h.id}>
                  <summary>
                    {h.config.start || 'Training'} · {new Date(h.time).toLocaleDateString('de')} ·{' '}
                    {h.config.names.join(', ')}
                  </summary>
                  <StatsList players={replay(h).players} />
                </details>
              ))}
            </>
          )}
          {page === 'Einstellungen' && (
            <Preferences
              {...props}
              clear={() => {
                if (confirm('Alle Spiele, Einstellungen und Kalibrierungen auf diesem Gerät löschen?')) {
                  localStorage.removeItem(key)
                  localStorage.removeItem('dartvision.players')
                  indexedDB.deleteDatabase('dartvision-cups')
                  location.reload()
                }
              }}
            />
          )}
          <nav>
            {nav.map(([title, I]) => (
              <button key={title} className={page === title ? 'active' : ''} onClick={() => go(title)}>
                <I />
                {title}
              </button>
            ))}
          </nav>
        </main>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
export type { Props, Stats }
