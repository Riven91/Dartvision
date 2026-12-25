const name = 'dartvision-VERSION',
  files = ASSETS
self.oninstall = (e) =>
  e.waitUntil(
    caches.open(name).then((c) => c.addAll(files.map((f) => new Request(f, { cache: 'reload' })))),
  )
self.onactivate = (e) =>
  e.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key !== name && key.startsWith('dartvision-')) await caches.delete(key)
      await self.clients.claim()
    })(),
  )
self.onfetch = (e) => {
  const url = new URL(e.request.url)
  if (url.origin !== location.origin || e.request.method !== 'GET') return
  const path = e.request.mode === 'navigate' ? '/index.html' : url.pathname
  if (files.includes(path))
    e.respondWith(caches.open(name).then(async (c) => (await c.match(path)) || fetch(e.request)))
}
self.onmessage = (e) => {
  if (e.data === 'activate') e.waitUntil(self.skipWaiting())
  if (e.data === 'status')
    e.waitUntil(
      caches.open(name).then(async (c) => {
        const keys = (await c.keys()).map((r) => new URL(r.url).pathname)
        e.ports[0].postMessage(files.every((f) => keys.includes(f)))
      }),
    )
}
