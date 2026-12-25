import { useEffect, useRef, useState } from 'react'
export function cameraError(e: unknown) {
  switch ((e as Error).name) {
    case 'NotAllowedError':
      return 'Kamerazugriff verweigert. In Chrome unter Website-Einstellungen erlauben.'
    case 'NotFoundError':
      return 'Keine Kamera gefunden.'
    case 'NotReadableError':
      return 'Kamera belegt oder unterbrochen. Andere Kamera-Apps schließen.'
    case 'OverconstrainedError':
      return 'Kameraeinstellung nicht verfügbar. Standardkamera wählen.'
    default:
      return 'Kamera konnte nicht gestartet werden.'
  }
}
export async function acquire(id: string) {
  const cam = { facingMode: { ideal: 'environment' }, ...(id ? { deviceId: { exact: id } } : {}) }
  for (const [w, h] of [
    [1920, 1080],
    [1280, 720],
    [0, 0],
  ]) {
    try {
      return await navigator.mediaDevices.getUserMedia({
        video: w ? { ...cam, width: { ideal: w }, height: { ideal: h }, frameRate: { ideal: 30 } } : cam,
        audio: false,
      })
    } catch (e) {
      if (!w || ['NotAllowedError', 'NotFoundError'].includes((e as Error).name)) throw e
    }
  }
  throw Error()
}
export type Control = 'zoom' | 'focusDistance' | 'exposureCompensation'
type Detail = MediaTrackSettings & Partial<Record<Control, number>>
type Range = { min: number; max: number; step: number }
type Caps = MediaTrackCapabilities & Partial<Record<Control, Range>> & { focusMode?: string[] }
let warm: { id: string; stream: MediaStream } | undefined
export const cameraWarm = () => !!warm?.stream.active
export function release() {
  warm?.stream.getTracks().forEach((x) => x.stop())
  warm = undefined
}
export function useCamera(id: string, enabled: boolean, cup = false) {
  const video = useRef<HTMLVideoElement>(null)
  const [devices, list] = useState<MediaDeviceInfo[]>([]),
    [error, fail] = useState(''),
    [detail, info] = useState<Detail>(),
    [caps, capabilities] = useState<Caps>({})
  const [tick, retry] = useState(0),
    [visible, show] = useState(!document.hidden)
  const [orientation, rotate] = useState(screen.orientation?.angle ?? 0)
  const restart = () => retry((x) => x + 1)
  useEffect(() => {
    const change = () => show(!document.hidden)
    const turn = () => rotate(screen.orientation?.angle ?? 0)
    document.addEventListener('visibilitychange', change)
    screen.orientation?.addEventListener('change', turn)
    return () => {
      document.removeEventListener('visibilitychange', change)
      screen.orientation?.removeEventListener('change', turn)
    }
  }, [])
  useEffect(() => {
    const v = video.current!
    info(undefined)
    fail('')
    if (!enabled || !visible || !v) {
      release()
      return
    }
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      fail(
        !window.isSecureContext
          ? 'HTTPS für Kamera erforderlich.'
          : 'Dieser Browser unterstützt keine Kamera.',
      )
      return
    }
    let stopped = false,
      stream: MediaStream | undefined
    const stop = () => stream?.getTracks().forEach((t) => t.stop())
    const reuse =
      cup && warm?.id === id && warm.stream.active && !warm.stream.getVideoTracks()[0]?.muted
        ? warm.stream
        : undefined
    if (!reuse) release()
    warm = undefined
    void (reuse ? Promise.resolve(reuse) : acquire(id))
      .then(async (s) => {
        stream = s
        if (stopped) {
          stop()
          return
        }
        const t = s.getVideoTracks()[0]
        function ready() {
          if (!stopped && v.videoWidth)
            info({ ...t.getSettings(), width: v.videoWidth, height: v.videoHeight })
        }
        t.onended = () => {
          if (!stopped) {
            info(undefined)
            fail('Kamera unterbrochen. Bitte neu starten.')
          }
        }
        t.onmute = () => {
          if (!stopped) info(undefined)
        }
        t.onunmute = ready
        v.onresize = ready
        v.srcObject = s
        await v.play()
        if (stopped) return
        ready()
        capabilities(t.getCapabilities?.() ?? {})
        try {
          const items = await navigator.mediaDevices.enumerateDevices()
          if (!stopped) list(items.filter((d) => d.kind === 'videoinput'))
        } catch {}
      })
      .catch((e) => {
        stop()
        if (!stopped) {
          info(undefined)
          fail(cameraError(e))
        }
      })
    return () => {
      stopped = true
      if (cup && stream?.active && !document.hidden) {
        const old = stream
        warm = { id, stream }
        setTimeout(() => {
          if (warm?.stream === old) release()
        }, 90000)
      } else stop()
      v.onresize = null
      v.srcObject = null
    }
  }, [id, enabled, tick, visible, cup])
  async function adjust(name: Control, value: number) {
    const t = (video.current?.srcObject as MediaStream | null)?.getVideoTracks()[0]
    if (!t) return
    try {
      await t.applyConstraints({
        advanced: [
          {
            ...(name === 'focusDistance' ? { focusMode: 'manual' } : {}),
            [name]: value,
          } as MediaTrackConstraintSet,
        ],
      })
      info({ ...t.getSettings(), width: video.current!.videoWidth, height: video.current!.videoHeight })
    } catch {
      fail('Einstellung wird nicht unterstützt. Kamera neu starten.')
    }
  }
  return { video, devices, detail, caps, adjust, error, restart, orientation, tick }
}
export function snapshot(v: HTMLVideoElement) {
  const frame = document.createElement('canvas')
  frame.width = v.videoWidth
  frame.height = v.videoHeight
  frame.getContext('2d')!.drawImage(v, 0, 0)
  return frame
}
