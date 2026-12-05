import { Router } from 'express'
import { one, run, now, j, logActivity } from '../db.ts'
import { HttpError, rateLimit } from '../auth.ts'
import { resolvePerson } from '../access.ts'
import { config } from '../config.ts'
import { ask, assistantProvider } from '../ai/assistant.ts'
import { speechEnabled, synthesizeSpeech, transcribeSpeech, speechStatus, SpeechUnavailable, sttEnabled } from '../ai/speech.ts'
import { asLang } from '../i18n.ts'
import { getPrefs, savePrefs } from '../prefs.ts'
import { summary, aiSummary, computeSuggestions, assistantStats } from '../insights.ts'
import { broadcastChange } from '../realtime.ts'
import { all } from '../db.ts'

export const assistantRouter = Router()

function decodeDataUrl(d: string, kinds: RegExp) {
  const m = /^data:([\w/+.-]+)(?:;[\w=.+-]+)*;base64,(.+)$/s.exec(String(d || ''))
  if (!m || !kinds.test(m[1])) throw new HttpError(400, 'bad_media')
  const buf = Buffer.from(m[2], 'base64')
  if (buf.length > 10 * 1024 * 1024) throw new HttpError(413, 'too_large')
  return { mime: m[1], buf }
}

assistantRouter.get('/status', (_req, res) => {
  const provider = assistantProvider()
  res.json({
    ai: provider !== 'basic',
    provider,
    stt: sttEnabled(),
    chatModel: provider === 'gemini' ? config.geminiModel : config.chatModel,
    visionModel: provider === 'gemini' ? config.geminiModel : config.visionModel,
    sttModel: config.geminiKey ? config.geminiSttModel : config.sttModel,
    ttsModel: config.geminiKey ? config.geminiTtsModel : config.ttsModel,
    speech: speechStatus(),
  })
})

async function recognize(audio: string, personId: string, lang: ReturnType<typeof asLang>, strict: boolean) {
  if (!sttEnabled()) throw new HttpError(503, 'voice_needs_ai')
  const { mime, buf } = decodeDataUrl(audio, /^audio\//)
  const names = all<{ name: string }>('SELECT name FROM family_members WHERE person_id = ? LIMIT 20', personId).map((m) => m.name)
  try {
    return (await transcribeSpeech(buf, mime, lang, names, strict)).slice(0, 1000)
  } catch (e: any) {
    if (e instanceof SpeechUnavailable) throw new HttpError(503, e.reason === 'quota' ? 'stt_quota' : 'voice_needs_ai')
    console.warn('[stt] Provider request failed:', e?.status || e?.name)
    throw new HttpError(502, 'stt_failed')
  }
}

assistantRouter.post('/transcribe', async (req, res) => {
  const u = req.user!
  if (u.role !== 'person') throw new HttpError(403, 'assistant_is_for_person')
  rateLimit(`stt:${u.id}`, 40, 5 * 60 * 1000)
  const transcript = await recognize(req.body?.audio, u.id, asLang(req.body?.lang || u.language), req.body?.strictLang === true)
  res.json({ transcript })
})

/** Main entry: text and/or recorded audio and/or a camera photo. */
assistantRouter.post('/ask', async (req, res) => {
  const u = req.user!
  if (u.role !== 'person') throw new HttpError(403, 'assistant_is_for_person')
  rateLimit(`ask:${u.id}`, 40, 5 * 60 * 1000)
  const b = req.body || {}
  let text = String(b.text || '').slice(0, 1000)
  let transcript: string | null = null
  let sttMs = 0
  if (b.audio) {
    const t0 = Date.now()
    transcript = await recognize(b.audio, u.id, asLang(b.lang || u.language), b.strictLang === true)
    sttMs = Date.now() - t0
    text = transcript
    if (!text) return res.json({ transcript: '', reply: '', empty: true })
  }
  let image: string | undefined
  if (b.image) {
    decodeDataUrl(b.image, /^image\/(jpeg|png|webp)$/)
    image = b.image
  }
  if (!text && !image) throw new HttpError(400, 'empty')
  const r = await ask({ personId: u.id, text, image, sessionId: b.sessionId, lang: b.lang })
  logActivity(u.id, u.id, image ? 'assistant_vision' : 'assistant_question', { engine: r.engine, tools: r.tools, risk: r.risk })
  res.json({ ...r, transcript, sttMs })
})

assistantRouter.post('/tts', async (req, res) => {
  const u = req.user!
  if (!speechEnabled()) throw new HttpError(503, 'tts_unavailable')
  rateLimit(`tts:${u.id}`, 60, 5 * 60 * 1000)
  const text = String(req.body?.text || '').slice(0, 1200)
  if (!text) throw new HttpError(400, 'empty')
  const personId = u.role === 'person' ? u.id : resolvePerson(req)
  const prefs = getPrefs(personId)
  const voice = ['alloy', 'ash', 'ballad', 'coral', 'echo', 'fable', 'nova', 'onyx', 'sage', 'shimmer', 'verse'].includes(req.body?.voice) ? req.body.voice : prefs.voice
  try {
    const { buffer, mime, provider } = await synthesizeSpeech(text, asLang(req.body?.lang || u.language), voice, prefs.speechRate, { male: prefs.companion === 'arman' })
    res.setHeader('Content-Type', mime)
    res.setHeader('X-Speech-Provider', provider)
    res.setHeader('Cache-Control', 'private, max-age=86400')
    res.send(buffer)
  } catch (e: any) {
    if (e instanceof SpeechUnavailable) throw new HttpError(503, e.reason === 'quota' ? 'tts_quota' : 'tts_unavailable')
    console.warn('[tts] Provider request failed:', e?.status || e?.name)
    throw new HttpError(502, 'tts_failed')
  }
})

// ------------- caregiver intelligence -------------
assistantRouter.get('/insights/summary', (req, res) => {
  const personId = resolvePerson(req, req.user!.role === 'caregiver' ? 'activity' : undefined)
  res.json(summary(personId, req.query.range === 'week' ? 'week' : 'day', asLang(req.query.lang || req.user!.language)))
})
assistantRouter.post('/insights/ai-summary', async (req, res) => {
  const personId = resolvePerson(req, 'activity')
  rateLimit(`aisum:${req.user!.id}`, 20, 10 * 60 * 1000)
  res.json(await aiSummary(personId, req.body?.range === 'week' ? 'week' : 'day', asLang(req.body?.lang || req.user!.language)))
})
assistantRouter.get('/insights/assistant', (req, res) => {
  const personId = resolvePerson(req, 'activity')
  res.json(assistantStats(personId))
})
assistantRouter.get('/insights/suggestions', (req, res) => {
  const personId = resolvePerson(req)
  res.json(computeSuggestions(personId))
})
assistantRouter.post('/insights/suggestions/:id/:decision', (req, res) => {
  const personId = resolvePerson(req, req.user!.role === 'caregiver' ? 'settings' : undefined)
  const s = one<any>("SELECT * FROM suggestions WHERE id = ? AND person_id = ? AND status = 'open'", req.params.id, personId)
  if (!s) throw new HttpError(404, 'not_found')
  const accept = req.params.decision === 'accept'
  run('UPDATE suggestions SET status = ?, decided_by = ?, decided_at = ? WHERE id = ?', accept ? 'accepted' : 'dismissed', req.user!.id, now(), s.id)
  if (accept) {
    savePrefs(personId, j(s.patch, {}), req.user!.id)
    broadcastChange(personId, ['prefs'])
  }
  logActivity(personId, req.user!.id, accept ? 'suggestion_accepted' : 'suggestion_dismissed', { kind: s.kind })
  res.json({ ok: true, prefs: getPrefs(personId) })
})
