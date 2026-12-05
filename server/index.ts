import express, { type Request, type Response, type NextFunction } from 'express'
import { existsSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { config } from './config.ts'
import './db.ts'
import { requireAuth, userFromToken, HttpError } from './auth.ts'
import { authRouter } from './routes/auth.ts'
import { connectionsRouter } from './routes/connections.ts'
import { dataRouter, publicDataRouter } from './routes/data.ts'
import { assistantRouter } from './routes/assistant.ts'
import { iotRouter, iotPublicRouter } from './routes/iot.ts'
import { notesRouter } from './routes/notes.ts'
import { demoRouter } from './routes/demo.ts'
import { addClient } from './realtime.ts'
import { startScheduler } from './engine/reminders.ts'
import { aiEnabled } from './ai/openai.ts'
import { upgradeDemoPortraits } from './seed/demo.ts'

if (config.demoEnabled) upgradeDemoPortraits()

export const app = express()
app.disable('x-powered-by')
app.set('trust proxy', 1)
app.use(express.json({ limit: '16mb' }))
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'same-origin')
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()')
  next()
})

app.get('/api/health', (_req, res) => res.json({ ok: true, ai: aiEnabled(), time: Date.now() }))
// Digital Asset Links: lets the Android APK (Trusted Web Activity) open full-screen without a URL bar.
app.get('/.well-known/assetlinks.json', (_req, res) => {
  const f = resolve('android/assetlinks.json')
  if (!existsSync(f)) return res.status(404).json([])
  res.type('application/json').sendFile(f)
})
// Android package for sideloading during the demo (built with PWABuilder from this deployment's URL).
app.get('/download/esim-ai.apk', (_req, res) => {
  const f = resolve('android/ESIM-AI.apk')
  if (!existsSync(f)) return res.status(404).send('APK not built yet')
  res.setHeader('Content-Type', 'application/vnd.android.package-archive')
  res.setHeader('Content-Disposition', 'attachment; filename="ESIM-AI.apk"')
  res.sendFile(f)
})
app.use('/api/auth', authRouter)
app.use('/api/demo', demoRouter)
app.use('/api', publicDataRouter)
app.use('/api/iot', iotPublicRouter)

/** Realtime stream (SSE). EventSource can't send headers, so the session token travels in the query. */
app.get('/api/stream', (req, res) => {
  const u = userFromToken(String(req.query.token || ''))
  if (!u) return res.status(401).end()
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' })
  res.write(`event: hello\ndata: ${JSON.stringify({ userId: u.id })}\n\n`)
  addClient(u.id, res)
})

app.use('/api', requireAuth)
app.use('/api/connections', connectionsRouter)
app.use('/api/assistant', assistantRouter)
app.use('/api/iot', iotRouter)
app.use('/api/notes', notesRouter)
app.use('/api', dataRouter)

app.use('/api', (_req, _res, next) => next(new HttpError(404, 'not_found')))

// Serve the built PWA in production.
const dist = resolve('dist')
if (existsSync(dist)) {
  app.use(
    express.static(dist, {
      setHeaders: (res, p) => {
        if (p.endsWith('sw.js') || p.endsWith('index.html') || p.endsWith('manifest.webmanifest')) res.setHeader('Cache-Control', 'no-cache')
      },
    }),
  )
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(join(dist, 'index.html')))
}

app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  const status = err instanceof HttpError ? err.status : err?.type === 'entity.too.large' ? 413 : 500
  if (status >= 500) console.error(err)
  res.status(status).json({ error: err instanceof HttpError ? err.code : status === 413 ? 'too_large' : 'server_error' })
})

if (process.env.NO_LISTEN !== '1') {
  app.listen(config.port, () => {
    console.log(`Memoro server on http://localhost:${config.port}  (AI: ${aiEnabled() ? 'OpenAI enabled' : 'basic mode — set OPENAI_API_KEY'})`)
    startScheduler()
  })
}
