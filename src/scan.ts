import { useEffect, useRef, useState } from 'react'
import { map, type Calibration } from './calibration'
import { order, polar, type Board, type Pt } from './geometry'
import type { Settings } from './store'
import { uuid } from './game'
import type { Result, State, Candidate, Detector } from './vision'
import { snapshot } from './camera'
export type Change = { id: string; kind: Parameters<Detector['command']>[0] }
export type Suggestion = Candidate & { frame: HTMLCanvasElement }
export type ScanProps = {
  cal: Calibration
  board: Board
  settings: Settings
  video: HTMLVideoElement
  change?: Change
  blocked?: boolean
  proposal: (s: Suggestion) => void
  removed: () => void
}
function roi(h: number[], r: number, v: HTMLVideoElement) {
  const points = order.map((_, i) => map(h, polar(i * 18, r * 1.17)))
  const xs = points.map((p) => p.x * v.videoWidth),
    ys = points.map((p) => p.y * v.videoHeight)
  const x = Math.max(0, Math.floor(Math.min(...xs))),
    y = Math.max(0, Math.floor(Math.min(...ys)))
  const w = Math.min(v.videoWidth, Math.ceil(Math.max(...xs))) - x,
    height = Math.min(v.videoHeight, Math.ceil(Math.max(...ys))) - y
  const u = v.videoWidth / w,
    b = v.videoHeight / height
  const H = h.map((a, i) =>
    i < 3 ? a * u - (h[i + 6] * x) / w : i < 6 ? a * b - (h[i + 3] * y) / height : a,
  )
  const full = (p: Pt) => ({ x: (p.x * w + x) / v.videoWidth, y: (p.y * height + y) / v.videoHeight })
  return { x, y, w, height, H, full }
}
export function useScan(props: ScanProps) {
  const { cal, board, video, settings: s, change } = props
  const latest = useRef(props)
  latest.current = props
  const worker = useRef<Worker | null>(null),
    generation = useRef(0),
    detailed = useRef(false)
  const [state, set] = useState<State>('INITIALIZING')
  const [debug, report] = useState<Result & { fps: number; frame: HTMLCanvasElement }>()
  const [failed, fail] = useState(false)
  useEffect(() => {
    const box = roi(cal.h, board.r[5], video)
    let instance: Worker
    try {
      instance = new Worker(new URL('./vision.worker.ts', import.meta.url), { type: 'module' })
    } catch {
      fail(true)
      return
    }
    worker.current = instance
    instance.onerror = () => {
      fail(true)
      instance.terminate()
    }
    instance.postMessage({
      options: {
        board,
        H: box.H,
        error: cal.error,
        delay: s.delay,
        sensitivity: s.sensitivity,
        debug: s.diagnostics,
      },
    })
    const power = s.performance === 'Energiesparend'
    const max = power ? 5 : s.performance === 'Hohe Genauigkeit' ? 10 : 8
    const high = power ? 640 : s.performance === 'Hohe Genauigkeit' ? 1280 : 960
    const fallback = document.createElement('canvas')
    let busy = false,
      stopped = false,
      last = 0,
      interval = 1000 / max,
      start = 0,
      epoch = 0,
      frames = 0,
      then = performance.now(),
      fps = 0
    let useBitmap = !!(window.OffscreenCanvas && window.createImageBitmap)
    async function capture() {
      const time = performance.now()
      if (
        stopped ||
        busy ||
        latest.current.blocked ||
        video.readyState < 2 ||
        time - last < interval - 5
      )
        return
      busy = true
      last = time
      start = time
      epoch = generation.current
      const scale = Math.min(
        1,
        (detailed.current ? high : power ? 264 : 360) / Math.max(box.w, box.height),
      )
      const w = Math.round(scale * box.w),
        h = Math.round(scale * box.height)
      try {
        if (useBitmap) {
          const bitmap = await createImageBitmap(video, box.x, box.y, box.w, box.height)
          if (stopped || epoch !== generation.current) {
            bitmap.close()
            busy = false
            return
          }
          instance.postMessage({ time, w, h, bitmap }, [bitmap])
        } else {
          if (fallback.width !== w || fallback.height !== h) {
            fallback.width = w
            fallback.height = h
          }
          const ctx = fallback.getContext('2d', { willReadFrequently: true })!
          ctx.drawImage(video, box.x, box.y, box.w, box.height, 0, 0, w, h)
          const pixels = ctx.getImageData(0, 0, w, h)
          instance.postMessage({ time, w, h, pixels }, [pixels.data.buffer])
        }
      } catch {
        if (!useBitmap) fail(true)
        useBitmap = false
        busy = false
      }
    }
    let prior: State = 'INITIALIZING'
    instance.onmessage = ({ data: r }: { data: Result }) => {
      busy = false
      if (stopped || epoch !== generation.current) return
      detailed.current = r.detail
      const now = performance.now(),
        cost = now - start
      frames++
      if (now - then >= 1000) {
        fps = (frames * 1000) / (now - then)
        then = now
        frames = 0
      }
      if (s.performance === 'Automatisch')
        interval = Math.min(420, Math.max(1000 / max, interval * 0.8 + cost * 0.34))
      if (r.state !== prior) {
        set(r.state)
        prior = r.state
      }
      if (s.diagnostics && (r.mask || frames === 0))
        report((prev) => ({
          ...r,
          mask: r.mask ?? prev?.mask,
          diff: r.diff ?? prev?.diff,
          proposal: r.proposal ?? prev?.proposal,
          fps,
          frame: snapshot(video),
        }))
      if (r.proposal && latest.current.blocked) instance.postMessage({ command: 'reset' })
      if (r.proposal && !latest.current.blocked)
        latest.current.proposal({
          ...r.proposal,
          id: uuid(),
          frame: snapshot(video),
          tip: box.full(r.proposal.tip),
          other: box.full(r.proposal.other),
        })
      if (r.removed) latest.current.removed()
    }
    const timer = setInterval(capture, 25)
    return () => {
      stopped = true
      clearInterval(timer)
      instance.terminate()
      worker.current = null
    }
  }, [cal, board, video, s.performance, s.sensitivity, s.delay, s.diagnostics])
  const command = change?.id
  const previous = useRef(command)
  useEffect(() => {
    if (previous.current !== command && change) {
      generation.current++
      detailed.current = false
      previous.current = command
      worker.current?.postMessage({ command: change.kind })
    }
  }, [command, change])
  return { state, debug, failed }
}
