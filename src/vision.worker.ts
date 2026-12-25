import { Detector, grayscale, morph, type Options, type Gray } from './vision'
type Mat = { data: Uint8Array; delete: () => void }
type Cv = {
  Mat: new (h: number, w: number, type: number) => Mat
  CV_8UC1: number
  MORPH_CROSS: number
  Size: new (w: number, h: number) => unknown
  getStructuringElement: (shape: number, size: unknown) => Mat
  erode: (a: Mat, b: Mat, k: Mat) => void
  dilate: (a: Mat, b: Mat, k: Mat) => void
  then: (cb: () => void) => void
}
let detector: Detector,
  backend = 'Canvas',
  canvas: OffscreenCanvas | undefined
function cvMorph(cv: Cv, g: Gray) {
  let mat: Mat | undefined, kernel: Mat | undefined
  try {
    mat = new cv.Mat(g.h, g.w, cv.CV_8UC1)
    mat.data.set(g.p)
    kernel = cv.getStructuringElement(cv.MORPH_CROSS, new cv.Size(3, 3))
    cv.dilate(mat, mat, kernel)
    cv.erode(mat, mat, kernel)
    cv.erode(mat, mat, kernel)
    cv.dilate(mat, mat, kernel)
    g.p.set(mat.data)
  } catch {
    backend = 'Canvas'
    detector.filter = morph
    morph(g)
  } finally {
    mat?.delete()
    kernel?.delete()
  }
}
async function load() {
  try {
    const path = '/opencv.js'
    const cv = (await import(/* @vite-ignore */ path)).default as Cv
    const ready = () => {
      if (cv.Mat) {
        detector.filter = (g) => cvMorph(cv, g)
        backend = 'OpenCV · WASM'
      }
    }
    if (cv.Mat) ready()
    else cv.then(ready)
  } catch {
    backend = 'Canvas'
  }
}
self.onmessage = ({
  data,
}: {
  data: {
    options?: Options
    command?: Parameters<Detector['command']>[0]
    bitmap?: ImageBitmap
    pixels?: ImageData
    w: number
    h: number
    time: number
  }
}) => {
  if (data.options) {
    detector = new Detector(data.options)
    void load()
    return
  }
  if (data.command) {
    detector.command(data.command)
    return
  }
  const start = performance.now(),
    { w, h, bitmap } = data
  let pixels = data.pixels
  if (bitmap) {
    canvas ??= new OffscreenCanvas(w, h)
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(bitmap, 0, 0, w, h)
    bitmap.close()
    pixels = ctx.getImageData(0, 0, w, h)
  }
  if (pixels) {
    const result = detector.step(grayscale(pixels.data, w, h), data.time)
    self.postMessage({ ...result, backend, ms: performance.now() - start })
  }
}
