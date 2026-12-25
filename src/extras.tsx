import { useEffect, useState } from 'react'
import { avg, checkout, replay, type Match, type Stats } from './game'
import type { Settings } from './store'
import { Modes, type Props } from './main'
let audio: AudioContext | undefined
export function announce(m: Match, state: ReturnType<typeof replay>, s: Settings) {
  if (s.sound && window.AudioContext)
    try {
      audio ??= new AudioContext()
      void audio.resume().catch(() => {})
      const o = audio.createOscillator(),
        gain = audio.createGain()
      o.frequency.value = state.previous?.bust && !state.current.darts ? 245 : 750
      gain.gain.setValueAtTime(0.055, audio.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.12)
      o.connect(gain)
      gain.connect(audio.destination)
      o.start()
      o.stop(audio.currentTime + 0.13)
    } catch {}
  const synth = window.speechSynthesis
  if (!synth) return
  synth.cancel()
  if (!s.voice) return
  const { active: p, players, previous: v, current, winner } = state,
    e = m.events.at(-1),
    f = e?.field
  const sentence = []
  if (f)
    sentence.push(
      f === '0'
        ? 'Fehlwurf'
        : f === '25'
          ? m.config.full
            ? 'Vollbull'
            : 'Bull'
          : f === 'Bull'
            ? 'Bullseye'
            : { S: 'Single', D: 'Doppel', T: 'Triple' }[f[0]] + ' ' + f.slice(1),
    )
  if (v && !current.darts) {
    if (v.bust) sentence.push('Überworfen')
    else sentence.push(v.score === 180 ? 'Einhundertachtzig Punkte!' : v.score + ' Punkte')
    if (v.won)
      sentence.push(
        'Checkout',
        players[v.who].name + (winner >= 0 ? ' hat das Spiel gewonnen' : ' gewinnt das Leg'),
      )
    else if (m.config.start) sentence.push('Noch ' + v.remaining + ' Punkte')
  }
  if (winner < 0) {
    if (!current.darts) sentence.push(p.name + ', du bist dran')
    else if (m.config.start) sentence.push('Noch ' + p.rest + ' Punkte')
    if (checkout(p.rest, 3 - current.darts, m.config, p.open)) sentence.push('Checkout möglich')
  }
  try {
    const u = new SpeechSynthesisUtterance(sentence.join('. '))
    u.lang = 'de-DE'
    u.rate = 1.09
    const voices = synth.getVoices().filter((v) => v.lang.startsWith('de'))
    u.voice = voices.find((v) => v.localService) ?? voices[0] ?? null
    synth.speak(u)
  } catch {}
}
export function StatsList({ players }: { players: { name: string; stats: Stats }[] }) {
  return (
    <>
      {players.map(({ name, stats: s }, i) => (
        <section key={i} className="panel">
          <h2>{name}</h2>
          <p>
            {s.legs} Legs · Ø {avg(s)} · {s.darts} Darts
            <br />
            Höchste Aufnahme {s.best} · Checkout {s.highOut || '–'}
            <br />
            100+ × {s.hundreds} · 140+ × {s.big} · 180 × {s.max}
          </p>
          <small>
            Checkoutquote{' '}
            {s.attempts && !s.sums
              ? ((s.success * 100) / s.attempts).toFixed(1) +
                ' % (' +
                s.success +
                ' / ' +
                s.attempts +
                ')'
              : '–'}
            {s.sums ? ' · Aufnahmesummen enthalten' : ''}
          </small>
        </section>
      ))}
    </>
  )
}
function Offline() {
  const [ready, set] = useState(false),
    [update, install] = useState<ServiceWorker>()
  useEffect(() => {
    let alive = true
    async function status() {
      if (!navigator.serviceWorker || !window.caches) return
      const reg = await navigator.serviceWorker.getRegistration()
      if (!alive || !reg) return
      install(reg.waiting ?? undefined)
      const worker = reg.active
      if (!worker) return
      const channel = new MessageChannel()
      channel.port1.onmessage = (e) => {
        if (alive) set(e.data === true)
        channel.port1.close()
      }
      worker.postMessage('status', [channel.port2])
    }
    void status().catch(() => {})
    const timer = setInterval(() => void status().catch(() => {}), 5000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [])
  return (
    <div className="panel">
      {ready ? 'Offline bereit' : 'Offline-Speicher noch nicht bereit'}
      {update && (
        <button
          onClick={() => {
            navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), {
              once: true,
            })
            update.postMessage('activate')
          }}
        >
          Update anwenden
        </button>
      )}
    </div>
  )
}
export function Preferences({ data, settings, clear, update }: { clear: () => void } & Props) {
  const s = data.settings
  const [r, set] = useState(s.profile.r.map(String))
  const values = r.map((v) => Number(v.replace(',', '.')))
  const valid = values.every((v, i) => v > (values[i - 1] ?? 0) && v <= 400)
  function profile(full: boolean) {
    update({
      cal: undefined,
      settings: { ...s, mode: 'Assistiert', profile: { ...s.profile, r: values, full } },
    })
  }
  function check(key: 'voice' | 'sound' | 'wake' | 'diagnostics', name: string) {
    return (
      <label className="check">
        {name}
        <input
          type="checkbox"
          checked={s[key]}
          onChange={(e) => {
            settings({ [key]: e.target.checked })
            if (key === 'voice') window.speechSynthesis?.cancel()
          }}
        />
      </label>
    )
  }
  const [saved, note] = useState(false)
  return (
    <div className="prefs">
      <h3>Erfassung</h3>
      <Modes data={data} settings={(mode) => settings({ mode })} />
      <h3>Scheibe</h3>
      <div className="row">
        {['Steeldart', 'Softdart'].map((name, i) => (
          <button
            key={i}
            className={s.soft === !!i ? 'selected' : ''}
            onClick={() => settings({ soft: !!i, mode: s.mode === 'Automatik' ? 'Assistiert' : s.mode })}
          >
            {name}
          </button>
        ))}
      </div>
      {s.soft && (
        <div className="panel">
          <p>
            Beispielmaße durch die Radien deiner Scheibe in mm ersetzen. Full Bull zählt ab dem nächsten
            Spiel durchgehend 50 als Doppel.
          </p>
          {[
            'Inner Bull',
            'Outer Bull',
            'Triple innen',
            'Triple außen',
            'Double innen',
            'Double außen',
          ].map((name, i) => (
            <label key={name}>
              {name}
              <input
                inputMode="decimal"
                value={r[i]}
                onChange={(e) => {
                  set(r.map((v, j) => (i === j ? e.target.value : v)))
                  note(false)
                }}
              />
            </label>
          ))}
          {!valid && <p className="error">Radien müssen positiv und aufsteigend sein.</p>}
          <label className="check">
            Full Bull
            <input
              type="checkbox"
              disabled={!valid}
              checked={s.profile.full}
              onChange={(e) => profile(e.target.checked)}
            />
          </label>
          <button
            disabled={!valid}
            onClick={() => {
              profile(s.profile.full)
              note(true)
            }}
          >
            {saved ? 'Gespeichert' : 'Radien speichern'}
          </button>
        </div>
      )}
      <h3>Spiel</h3>
      {check('voice', 'Deutsche Sprachausgabe')}
      {check('sound', 'Bestätigungston')}
      {check('wake', 'Display aktiv halten')}
      {!navigator.wakeLock && <small>Displaysperre wird vom Browser nicht unterstützt.</small>}
      <h3>Kamera</h3>
      <label>
        Leistungsprofil
        <select value={s.performance} onChange={(e) => settings({ performance: e.target.value })}>
          {['Automatisch', 'Energiesparend', 'Ausgewogen', 'Hohe Genauigkeit'].map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </label>
      {(
        [
          ['sensitivity', 'Empfindlichkeit', 0.6, 1.6, 0.05],
          ['delay', 'Stabilisierungszeit in ms', 200, 1400, 20],
          ['threshold', 'Annahmeschwelle', 75, 100, 1],
        ] as const
      ).map(([k, name, min, max, step]) => (
        <label key={k}>
          {name} · {s[k]}
          <input
            type="range"
            min={min}
            max={max}
            step={step}
            value={s[k]}
            onChange={(e) => settings({ [k]: +e.target.value })}
          />
        </label>
      ))}
      {check('diagnostics', 'Diagnosemodus')}
      <h3>App und Daten</h3>
      <Offline />
      <p>
        Chrome-Menü öffnen und „Zum Startbildschirm hinzufügen“ wählen. Kamerabilder werden nur während
        der Analyse im Arbeitsspeicher gehalten.
      </p>
      <button className="error" onClick={clear}>
        Lokale Daten löschen
      </button>
    </div>
  )
}
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  void navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {})
