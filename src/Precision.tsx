import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Undo2 } from 'lucide-react'
import { calibrate, overlay, rectify, reference, refs, type Calibration } from './calibration'
import { type Board, type Pt } from './geometry'
import { Disk } from './Board'

export function ImageView({ frame }: { frame: HTMLCanvasElement }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current!.replaceChildren(frame)
  }, [frame])
  return <div ref={ref} />
}
export function Precision({
  frame,
  points,
  active,
  move,
  pick,
  draw,
}: {
  frame: HTMLCanvasElement
  points: Pt[]
  active: number
  move: (p: Pt, i: number) => void
  pick: (i: number) => void
  draw?: (c: HTMLCanvasElement) => void
}) {
  const ref = useRef<HTMLCanvasElement>(null),
    drag = useRef(-1)
  useEffect(() => {
    const canvas = ref.current!,
      ctx = canvas.getContext('2d')!,
      w = frame.width,
      h = frame.height
    canvas.width = w
    canvas.height = h
    ctx.drawImage(frame, 0, 0)
    draw?.(canvas)
    const k = w / 360
    points.forEach((p, i) => {
      const x = p.x * w,
        y = p.y * h
      ctx.strokeStyle = i === active ? '#ffe345' : '#27edab'
      ctx.lineWidth = k * 2
      ctx.beginPath()
      ctx.arc(x, y, k * 11, 0, Math.PI * 2)
      ctx.stroke()
      ctx.fillStyle = ctx.strokeStyle
      ctx.fillRect(x - k, y - k, 2 * k, 2 * k)
      ctx.font = 'bold ' + k * 14 + 'px sans-serif'
      ctx.fillText(String(i + 1), x + 10 * k, y - 9 * k)
    })
    const p = points[active]
    if (p) {
      const size = Math.min(w * 0.28, h * 0.4),
        x = p.x < 0.5 ? w - size : 0,
        y = p.y < 0.5 ? h - size : 0
      ctx.fillStyle = '#111'
      ctx.fillRect(x, y, size, size)
      ctx.drawImage(frame, p.x * w - size / 8, p.y * h - size / 8, size / 4, size / 4, x, y, size, size)
      ctx.strokeStyle = '#ffe345'
      ctx.lineWidth = k
      ctx.strokeRect(x, y, size, size)
      ctx.beginPath()
      ctx.moveTo(x, y + size / 2)
      ctx.lineTo(x + size, y + size / 2)
      ctx.moveTo(x + size / 2, y)
      ctx.lineTo(x + size / 2, y + size)
      ctx.stroke()
    }
  }, [frame, points, active, draw])
  function shift(x: number, y: number) {
    const p = points[active]
    if (p) move({ x: p.x + x / frame.width, y: p.y + y / frame.height }, active)
  }
  function pointer(e: React.PointerEvent<HTMLCanvasElement>, begin = false) {
    const r = e.currentTarget.getBoundingClientRect(),
      x = (e.clientX - r.left) / r.width,
      y = (e.clientY - r.top) / r.height
    if (begin) {
      e.currentTarget.setPointerCapture(e.pointerId)
      const idx = points.findIndex((p) => Math.hypot((p.x - x) * r.width, (p.y - y) * r.height) < 14)
      drag.current = idx >= 0 ? idx : active
      pick(drag.current)
    }
    if (drag.current >= 0)
      move({ x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) }, drag.current)
  }
  return (
    <>
      <canvas
        className="precision"
        ref={ref}
        onPointerDown={(e) => pointer(e, true)}
        onPointerMove={(e) => pointer(e)}
        onLostPointerCapture={() => (drag.current = -1)}
      />
      {points[active] && (
        <div className="row">
          {[ArrowLeft, ArrowUp, ArrowDown, ArrowRight].map((I, i) => (
            <button
              key={i}
              aria-label={['Links', 'Oben', 'Unten', 'Rechts'][i]}
              onClick={() => shift([-1, 0, 0, 1][i], [0, -1, 1, 0][i])}
            >
              <I />
            </button>
          ))}
        </div>
      )}
    </>
  )
}
export function Wizard({
  frame,
  board,
  profile,
  save,
  cancel,
  existing,
  video,
}: {
  video: HTMLVideoElement
  frame: HTMLCanvasElement
  board: Board
  profile: string
  save: (c: Calibration) => void
  cancel: () => void
  existing?: Calibration
}) {
  const [points, set] = useState<Pt[]>(existing?.points ?? []),
    [index, pick] = useState(existing ? 4 : 0)
  const [history, push] = useState<Pt[][]>([]),
    [preview, show] = useState(existing),
    [error, fail] = useState('')
  const guide = reference(index, board)
  const [stable, stability] = useState(false)
  useEffect(() => {
    // Compare the live board with the actual frame being annotated. Do not retain either image.
    const canvas = document.createElement('canvas')
    const w = 160,
      h = Math.round((w * frame.height) / frame.width)
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    function sample(source: CanvasImageSource) {
      ctx.drawImage(source, 0, 0, w, h)
      return ctx.getImageData(0, 0, w, h).data
    }
    const baseline = sample(frame)
    const copy = document.createElement('canvas')
    copy.width = frame.width
    copy.height = frame.height
    const liveContext = copy.getContext('2d')!
    let consecutive = 0
    const timer = setInterval(() => {
      if (video.readyState < 2) {
        consecutive = 0
        stability(false)
        return
      }
      liveContext.drawImage(video, 0, 0)
      const live = sample(copy)
      let changed = 0,
        light = 0
      for (let i = 1; i < live.length; i += 4) light += live[i] - baseline[i]
      light /= w * h
      for (let i = 1; i < live.length; i += 4)
        if (Math.abs(live[i] - baseline[i] - light) > 24) changed++
      consecutive = changed < 0.027 * w * h && Math.abs(light) < 26 ? consecutive + 1 : 0
      stability(consecutive >= 3)
    }, 160)
    return () => clearInterval(timer)
  }, [frame, video])

  function check() {
    try {
      show(calibrate(points, board, profile))
      fail('')
    } catch (e) {
      fail((e as Error).message)
    }
  }
  return (
    <div>
      {preview ? (
        <>
          <p>
            Stimmen alle grünen Ringe und Segmentgrenzen mit den Drähten überein? Nur bei unveränderter
            Position bestätigen.
          </p>
          <ImageView frame={marked(frame, preview, board)} />
          <small>Reprojektionsfehler inkl. Bull · {preview.error.toFixed(2)} mm</small>
          <details>
            <summary>Entzerrte Scheibe</summary>
            <ImageView frame={rectify(frame, preview.h, board)} />
          </details>
          <p className={stable ? 'active' : 'error'}>
            {stable
              ? 'Livebild stabil'
              : 'Stabilität prüfen … Bei verschobener Kamera neues Standbild aufnehmen.'}
          </p>
          <button className="primary" disabled={!stable} onClick={() => save(preview)}>
            Übereinstimmung bestätigen
          </button>
          <button onClick={() => show(undefined)}>Punkte anpassen</button>
        </>
      ) : (
        <>
          <div className="guide">
            <Disk board={board} guide={guide.angle} />
            <div>
              <h2>
                {index + 1} · {guide.label}
              </h2>
              <small>
                {index === 4
                  ? 'Mitte des roten Bulls markieren.'
                  : 'Grenze am Außenrand des Doppelrings antippen. Punkt ziehen oder pixelweise verschieben.'}
              </small>
            </div>
          </div>
          <Precision
            frame={frame}
            active={index}
            points={points}
            pick={pick}
            move={(p, i) => {
              push((h) => [...h.slice(-49), points])
              const next = points.slice()
              next[i] = p
              set(next)
              fail('')
            }}
          />
          <div className="row">
            <button
              aria-label="Rückgängig"
              disabled={!history.length}
              onClick={() => {
                const prev = history.at(-1)!
                set(prev)
                push(history.slice(0, -1))
                pick(Math.min(prev.length, index))
              }}
            >
              <Undo2 />
            </button>
            {points.length < refs.length && (
              <button disabled={!points[index]} onClick={() => pick(points.length)}>
                {points.length < 5 ? 'Nächster Punkt' : 'Zusatzpunkt'}
              </button>
            )}
          </div>
          {error && <p className="error">{error}</p>}
          {points.length >= 5 && (
            <button className="primary" onClick={check}>
              Kalibrierung prüfen
            </button>
          )}
        </>
      )}
      <button onClick={cancel}>Neues Standbild</button>
    </div>
  )
}
export function marked(frame: HTMLCanvasElement, cal: Calibration, b: Board) {
  const copy = document.createElement('canvas')
  copy.width = frame.width
  copy.height = frame.height
  copy.getContext('2d')!.drawImage(frame, 0, 0)
  overlay(copy, cal.h, b)
  return copy
}
