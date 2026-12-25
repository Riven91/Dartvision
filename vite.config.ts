import { defineConfig } from 'vite'
import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
// The distribution embeds its WASM binary. Expose the UMD factory as a local worker module.
function opencv() {
  return (
    readFileSync('node_modules/@techstark/opencv-js/dist/opencv.js', 'utf8').replace(
      '}(this, function ()',
      '}(globalThis, function ()',
    ) + '\nexport default globalThis.cv;'
  )
}
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'local-opencv',
      configureServer(server) {
        server.middlewares.use('/opencv.js', (_, res) => {
          res.setHeader('Content-Type', 'text/javascript')
          res.end(opencv())
        })
      },
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'opencv.js', source: opencv() })
      },
    },
  ],
  worker: { format: 'es' },
})
