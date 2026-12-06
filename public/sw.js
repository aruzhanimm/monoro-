/* Memoro service worker: app-shell caching, Web Push, notification actions & deep links. */
const VERSION = 'memoro-v2'
const SHELL = ['/', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/badge.png', '/icons/icon.svg']

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).catch(() => {}))
  self.skipWaiting()
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k)
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== location.origin || url.pathname.startsWith('/api/')) return // never cache private API data
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((r) => {
          const copy = r.clone()
          caches.open(VERSION).then((c) => c.put('/', copy))
          return r
        })
        .catch(() => caches.match('/')),
    )
    return
  }
  // Photos/audio go straight to the network (browser HTTP cache handles them); only cache the app shell files.
  if (req.destination === 'image' && !url.pathname.startsWith('/icons/')) return
  if (req.destination === 'audio' || req.destination === 'video') return
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/') || url.pathname.startsWith('/sounds/')) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((r) => {
            if (r.ok) {
              const copy = r.clone()
              caches.open(VERSION).then((c) => c.put(req, copy))
            }
            return r
          }),
      ),
    )
  }
})

self.addEventListener('push', (e) => {
  let d = {}
  try {
    d = e.data ? e.data.json() : {}
  } catch {
    d = { title: 'Memoro', body: e.data ? e.data.text() : '' }
  }
  const title = d.title || 'Memoro'
  const opts = {
    body: d.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/badge.png',
    tag: d.tag || undefined,
    renotify: !!d.renotify && !!d.tag,
    requireInteraction: !!d.requireInteraction,
    vibrate: [180, 90, 180, 90, 260],
    timestamp: Date.now(),
    actions: (d.actions || []).slice(0, 3),
    data: { url: d.url || '/', actionToken: d.actionToken, occurrenceId: d.occurrenceId, kind: d.kind },
  }
  if (d.image) opts.image = d.image
  e.waitUntil(
    (async () => {
      await self.registration.showNotification(title, opts)
      // If an app window is open, let it react immediately (full-screen reminder).
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const w of wins) w.postMessage({ type: 'push', kind: d.kind, url: d.url, occurrenceId: d.occurrenceId })
    })(),
  )
})

self.addEventListener('notificationclick', (e) => {
  const n = e.notification
  const data = n.data || {}
  n.close()
  e.waitUntil(
    (async () => {
      const quick = ['done', 'snooze', 'remind'].includes(e.action)
      if (e.action && data.actionToken) {
        try {
          await fetch('/api/push-action', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: data.actionToken, action: e.action }) })
          const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
          for (const w of wins) w.postMessage({ type: 'action-done', action: e.action })
          if (quick) return
        } catch {
          // offline → fall through and open the reminder screen
        }
      }
      const target = new URL(data.url || '/', self.location.origin).href
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const w of wins) {
        if (new URL(w.url).origin === self.location.origin) {
          await w.focus()
          if (data.occurrenceId && data.kind === 'reminder') w.postMessage({ type: 'open-reminder', occurrenceId: data.occurrenceId })
          else if ('navigate' in w) await w.navigate(target).catch(() => {})
          return
        }
      }
      await self.clients.openWindow(target)
    })(),
  )
})

self.addEventListener('message', (e) => {
  if (e.data === 'skipWaiting') self.skipWaiting()
})
