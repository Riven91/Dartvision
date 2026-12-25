import { useEffect, useRef, useState } from 'react'
import { Camera, Pause, Play } from 'lucide-react'
import { useCamera, snapshot, type Control } from './camera'
import { map, inverse, rectify, type Calibration } from './calibration'
import { Precision, Wizard, ImageView } from './Precision'
import { Input, type Action } from './Board'
import { hit, type Pt } from './geometry'
import { useScan, type Change, type Suggestion, type ScanProps } from './scan'
import { labels, type Gray } from './vision'
import { defaults, uuid, replay } from './game'
import { Sheet, type Props } from './main'
export type { Change }
type StudioProps = Props & {
  cup?: boolean
  onShot?: (e: Action, id: string) => void
  switchManual?: () => void
  blocked?: boolean
  compact?: boolean
  change?: Change
}
type Session = { cal: Calibration; token: string }
function grayscaleCanvas({ p, w, h }: Gray) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!,
    out = ctx.createImageData(w, h)
  for (let i = 0; i < p.length; i++) {
    out.data.fill(p[i], 4 * i, 4 * i + 3)
    out.data[4 * i + 3] = 255
  }
  ctx.putImageData(out, 0, 0)
  return canvas
}
function Monitor(
  props: ScanProps & {
    reset: () => void
    free: () => void
    test: boolean
    missed: () => void
    waiting: boolean
  },
) {
  const { state, debug, failed } = useScan(props)
  const waiting = props.waiting || state === 'WAITING_FOR_REMOVAL'
  const invalid = state === 'RECALIBRATION_REQUIRED' || failed
  return (
    <>
      <div className={invalid ? 'banner error' : 'banner'} aria-live="polite">
        {failed ? 'Bildanalyse unterbrochen' : waiting ? 'Darts herausziehen' : labels[state]}
      </div>
      {invalid && <button onClick={props.reset}>Position neu prüfen</button>}
      {waiting && (
        <button className="primary" onClick={props.free}>
          Scheibe ist frei
        </button>
      )}
      {props.test && !waiting && (
        <button disabled={state !== 'READY'} onClick={props.missed}>
          Dart nicht erkannt
        </button>
      )}
      {debug && (
        <details open>
          <summary>Diagnose · {labels[state]}</summary>
          <small>
            {debug.backend} · {debug.ms?.toFixed(1)} ms · {debug.fps.toFixed(1)} Bilder/s · Qualität{' '}
            {debug.proposal?.quality ?? '–'}
          </small>
          Original
          <ImageView frame={debug.frame} />
          Entzerrt
          <ImageView frame={rectify(debug.frame, props.cal.h, props.board)} />
          {debug.diff && (
            <>
              Differenz
              <ImageView frame={grayscaleCanvas(debug.diff)} />
            </>
          )}
          {debug.mask && (
            <>
              Konturen und Achse
              <div className="axis">
                <ImageView frame={grayscaleCanvas(debug.mask)} />
                {debug.proposal && (
                  <svg viewBox="0 0 1 1" preserveAspectRatio="none">
                    <line
                      x1={debug.proposal.tip.x}
                      y1={debug.proposal.tip.y}
                      x2={debug.proposal.other.x}
                      y2={debug.proposal.other.y}
                      stroke="cyan"
                      strokeWidth=".005"
                    />
                    <circle cx={debug.proposal.tip.x} cy={debug.proposal.tip.y} r=".012" fill="red" />
                  </svg>
                )}
              </div>
            </>
          )}
        </details>
      )}
    </>
  )
}
const empty = { correct: 0, wrong: 0, missed: 0, falseAlarms: 0 }
export function Studio({
  cup,
  data,
  board,
  settings,
  update,
  onShot,
  switchManual,
  compact,
  change,
  blocked,
}: StudioProps) {
  const s = data.settings
  const [enabled, enable] = useState(!onShot || !!data.cal)
  const cam = useCamera(s.device, enabled, cup)
  const { video, detail: d } = cam
  const profile = JSON.stringify([
    d?.deviceId,
    d?.width,
    d?.height,
    cam.orientation,
    d?.zoom ?? 1,
    board,
  ])
  const token = profile + '-' + cam.tick
  const [session, arm] = useState<Session>(),
    [frame, freeze] = useState<HTMLCanvasElement>(),
    [reuse, verify] = useState(false)
  const [candidate, ask] = useState<Suggestion>(),
    [position, move] = useState<Pt>(),
    [direct, show] = useState(false)
  const [test, run] = useState(false),
    [scores, record] = useState(empty),
    [waiting, wait] = useState(false)
  const [cmd, send] = useState<Change>()
  const [quality, note] = useState<number>()
  const pending = useRef(false)
  const cal = session?.token === token ? session.cal : undefined
  const saved = data.cal?.key === profile ? data.cal : data.profiles?.[profile]
  const active = !!cal && (!!onShot || test)
  const total = scores.correct + scores.wrong + scores.missed
  const good = total >= 12 && scores.correct / total >= 0.9 && !scores.falseAlarms
  const state = onShot && data.game && direct ? replay(data.game) : undefined
  function reset() {
    note(undefined)
    freeze(undefined)
    arm(undefined)
    run(false)
    ask(undefined)
    move(undefined)
    pending.current = false
    wait(false)
    show(false)
  }
  useEffect(() => {
    reset()
  }, [token, enabled])
  useEffect(() => {
    if (change && active) {
      send(change)
      wait(change.kind === 'remove')
      ask(undefined)
      show(false)
      move(undefined)
      pending.current = false
    }
  }, [change])
  function command(kind: Change['kind']) {
    send({ kind, id: uuid() })
    wait(kind === 'remove')
    ask(undefined)
    pending.current = false
    show(false)
    move(undefined)
  }
  function finish(field?: string) {
    if (!candidate) return
    if (test) {
      const k = !field ? 'falseAlarms' : field === candidate.field ? 'correct' : 'wrong'
      record({ ...scores, [k]: scores[k] + 1 })
    } else if (field) {
      onShot?.({ field }, candidate.id)
      show(false)
      move(undefined)
      return
    }
    command(!field ? 'discard' : test && (total + 1) % 3 === 0 ? 'remove' : 'confirm')
  }
  function proposal(c: Suggestion) {
    if (pending.current || waiting) return
    pending.current = true
    note(c.quality)
    if (
      onShot &&
      s.mode === 'Automatik' &&
      cal?.passed &&
      c.quality >= s.threshold &&
      c.distance >= 2.5 &&
      !c.ambiguous
    ) {
      onShot({ field: c.field }, c.id)
      return
    }
    ask(c)
    move(undefined)
    show(false)
  }
  function shot(use = false) {
    if (!video.current?.videoWidth) return
    verify(use)
    freeze(snapshot(video.current))
  }
  function accept(c: Calibration) {
    arm({ cal: c, token })
    freeze(undefined)
    if (!c.passed && s.mode === 'Automatik') update({ cal: c, settings: { ...s, mode: 'Assistiert' } })
    else update({ cal: c })
  }
  const controlNames: Record<Control, string> = {
    zoom: 'Zoom',
    focusDistance: 'Fokus',
    exposureCompensation: 'Belichtung',
  }
  const field = position && cal ? hit(map(inverse(cal.h), position), board).field : candidate?.field
  return (
    <section className={'studio ' + (compact ? 'compact' : '')}>
      <video autoPlay playsInline muted ref={video} className={!d || frame ? 'hidden' : ''} />
      {cam.error && (
        <>
          <p className="error">{cam.error}</p>
          {s.device && <button onClick={() => settings({ device: '' })}>Standardkamera wählen</button>}
        </>
      )}
      {!enabled || cam.error ? (
        <button
          onClick={() => {
            enable(true)
            cam.restart()
          }}
        >
          <Camera />
          Kamera starten
        </button>
      ) : (
        <>
          {!d && <p>Kamera wird gestartet …</p>}
          {d && !frame && !active && (
            <>
              <small>
                {d.width} × {d.height} · {board.name}
              </small>
              {!cal ? (
                <>
                  <p>
                    Handy fest und außerhalb des Wurfbereichs aufstellen. Die ganze leere Scheibe muss
                    scharf und gut beleuchtet sein. Die 20 liegt oben.
                  </p>
                  <label>
                    Kamera
                    <select value={s.device} onChange={(e) => settings({ device: e.target.value })}>
                      <option value="">Rückkamera bevorzugen</option>
                      {cam.devices.map((d, i) => (
                        <option key={d.deviceId} value={d.deviceId}>
                          {d.label || 'Kamera ' + (i + 1)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {(Object.keys(controlNames) as Control[]).map((k) => {
                    const range = cam.caps[k]
                    if (
                      !range ||
                      range.min === range.max ||
                      (k === 'focusDistance' && !cam.caps.focusMode?.includes('manual'))
                    )
                      return null
                    return (
                      <label key={k}>
                        {controlNames[k]} · {d[k]}
                        <input
                          type="range"
                          min={range.min}
                          max={range.max}
                          step={range.step || 0.1}
                          defaultValue={d[k]}
                          onChange={(e) => void cam.adjust(k, +e.target.value)}
                        />
                      </label>
                    )
                  })}
                  {saved && (
                    <button className="primary" onClick={() => shot(true)}>
                      Gespeicherte Position prüfen
                    </button>
                  )}
                  <button className={saved ? '' : 'primary'} onClick={() => shot()}>
                    <Camera />
                    Standbild aufnehmen
                  </button>
                </>
              ) : (
                <>
                  <p>
                    Kalibrierung bestätigt. Für den Praxistest die Scheibe leeren und auf „Wurfbereit“
                    warten.
                  </p>
                  <button
                    className="primary"
                    onClick={() => {
                      record(empty)
                      run(true)
                    }}
                  >
                    <Play />
                    Praxistest starten
                  </button>
                  <button onClick={reset}>Neu kalibrieren</button>
                </>
              )}
            </>
          )}
          {frame && <small>{labels.CALIBRATING}</small>}
          {frame && video.current && (
            <Wizard
              video={video.current}
              board={board}
              profile={profile}
              frame={frame}
              existing={reuse ? saved : undefined}
              save={accept}
              cancel={() => freeze(undefined)}
            />
          )}
          {active && (
            <button onClick={() => command('free')}>Leere Scheibe · Erkennung zurücksetzen</button>
          )}
          {active && cal && video.current && (
            <>
              {test && (
                <p>
                  Aufnahme {Math.ceil((total + (waiting ? 0 : 1)) / 3)} ·{' '}
                  {waiting
                    ? 'Darts entfernen'
                    : 'Dart ' + ((total % 3) + 1) + ' einzeln werfen und Feld vergleichen.'}
                </p>
              )}
              <Monitor
                cal={cal}
                settings={s}
                board={board}
                video={video.current}
                change={cmd}
                blocked={!!candidate || blocked}
                proposal={proposal}
                removed={() => wait(false)}
                free={() => command('free')}
                waiting={waiting}
                test={test}
                missed={() => {
                  record({ ...scores, missed: scores.missed + 1 })
                  command((total + 1) % 3 === 0 ? 'remove' : 'confirm')
                }}
                reset={reset}
              />
              {quality !== undefined && <small>Letzte Erkennungsqualität · {quality} / 100</small>}
              {test && (
                <section className="panel">
                  <h2>{total} Testdarts</h2>
                  <p>
                    {scores.correct} richtig · {scores.wrong} falsch · {scores.missed} übersehen ·{' '}
                    {scores.falseAlarms} falsche Auslösungen
                  </p>
                  <p>
                    {total
                      ? 'Gemessene Feldtrefferquote ' +
                        ((scores.correct * 100) / total).toFixed(1) +
                        ' % · '
                      : ''}
                    {total < 12
                      ? 'Zu wenige Würfe für eine Empfehlung. Mindestens 12 Darts testen.'
                      : good
                        ? 'Automatik möglich.'
                        : 'Assistierter Modus empfohlen.'}
                  </p>
                  {good && !waiting && total % 3 === 0 && (
                    <button
                      className="primary"
                      onClick={() => {
                        update({ cal: { ...cal, passed: true }, settings: { ...s, mode: 'Automatik' } })
                        reset()
                      }}
                    >
                      Automatik aktivieren
                    </button>
                  )}
                  <button onClick={reset}>Test beenden</button>
                </section>
              )}
            </>
          )}
          <button onClick={() => enable(false)}>
            <Pause />
            {onShot ? 'Kamera pausieren' : 'Kamera stoppen'}
          </button>
        </>
      )}
      {!enabled && <small>{labels.PAUSED}</small>}
      {onShot && (!active || cam.error) && (
        <button className="primary" onClick={switchManual}>
          Ohne Kamera spielen
        </button>
      )}
      {onShot && active && !waiting && (
        <button
          onClick={() => {
            if (video.current?.videoWidth) {
              const frame = snapshot(video.current)
              ask({
                frame,
                quality: 0,
                tip: { x: 0.5, y: 0.5 },
                other: { x: 0, y: 0 },
                id: uuid(),
                field: '',
                ambiguous: true,
                distance: 0,
              })
              move(undefined)
              show(false)
            }
          }}
        >
          Treffer im Bild markieren
        </button>
      )}
      {candidate && (
        <Sheet title="Treffer prüfen" close={() => finish()}>
          <p>
            {candidate.field
              ? 'Vorschlag ' + candidate.field + ' · Erkennungsqualität ' + candidate.quality + ' / 100'
              : ''}{' '}
            {candidate.quality < 50
              ? 'Eintrittsstelle antippen oder Feld auswählen.'
              : 'Position bei Bedarf verschieben.'}
          </p>
          {direct ? (
            <Input
              c={data.game?.config ?? defaults}
              board={board}
              open={state?.active.open ?? true}
              rest={state?.active.rest ?? 501}
              allowSum={false}
              send={(a) => finish(a.field)}
            />
          ) : (
            <>
              <Precision
                frame={candidate.frame}
                points={position ? [position] : candidate.field ? [candidate.tip] : []}
                active={0}
                pick={() => {}}
                move={move}
              />
              <button
                className="primary"
                disabled={!position && candidate.quality < 50}
                onClick={() => finish(field)}
              >
                {field} bestätigen
              </button>
              <div className="row">
                <button onClick={() => show(true)}>Feld auswählen</button>
                <button onClick={() => finish('0')}>Fehlwurf</button>
              </div>
            </>
          )}
          <button onClick={() => finish()}>Erkennung verwerfen</button>
        </Sheet>
      )}
    </section>
  )
}
