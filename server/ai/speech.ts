/**
 * Speech providers with graceful fallback.
 *  TTS order (configurable via TTS_PROVIDERS): Azure Speech (native kk-KZ neural voices) → Gemini → OpenAI.
 *  STT: Gemini → OpenAI. Unconfigured providers are skipped; a provider that hits its quota (HTTP 429)
 *  is parked until its retry time so we don't burn requests or add latency.
 * When every provider is unavailable the API answers 503 with a reason and the PWA falls back to the
 * phone's own voice / speech recognition and tells the user so.
 */
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { config } from '../config.ts'
import type { Lang } from '../i18n.ts'
import { aiEnabled, AIError, speak, transcribe } from './openai.ts'

const LANG = { kk: 'kk-KZ', ru: 'ru-RU', en: 'en-GB' }

/** Azure neural voices: real Kazakh voices exist (Aigul / Daulet). */
const AZURE_VOICES: Record<Lang, { f: string; m: string }> = {
  kk: { f: 'kk-KZ-AigulNeural', m: 'kk-KZ-DauletNeural' },
  ru: { f: 'ru-RU-SvetlanaNeural', m: 'ru-RU-DmitryNeural' },
  en: { f: 'en-GB-SoniaNeural', m: 'en-GB-RyanNeural' },
}

export class SpeechUnavailable extends Error {
  reason: 'quota' | 'not_configured' | 'failed'
  retryAt: number | null
  constructor(reason: 'quota' | 'not_configured' | 'failed', retryAt: number | null = null) {
    super(reason)
    this.reason = reason
    this.retryAt = retryAt
  }
}

// ---------- quota parking ----------
const parked = new Map<string, number>()
const isParked = (k: string) => (parked.get(k) || 0) > Date.now()
function park(k: string, body: string) {
  const m = /retry in (?:(\d+)h)?(?:(\d+)m)?([\d.]+)s/i.exec(body)
  const ms = m ? ((+(m[1] || 0) * 60 + +(m[2] || 0)) * 60 + +m[3]) * 1000 : 10 * 60_000
  parked.set(k, Date.now() + Math.min(ms, 24 * 3600_000))
  console.warn(`[speech] ${k} quota reached — paused until ${new Date(parked.get(k)!).toISOString()}`)
}

export const azureEnabled = () => !!(config.azureSpeechKey && config.azureSpeechRegion)
export const speechEnabled = () => azureEnabled() || !!config.geminiKey || aiEnabled()
export const sttEnabled = () => !!config.geminiKey || aiEnabled()

export function speechStatus() {
  return {
    tts: { azure: azureEnabled(), gemini: !!config.geminiKey && !isParked('gemini-tts'), openai: aiEnabled() },
    stt: { gemini: !!config.geminiKey && !isParked('gemini-stt'), openai: aiEnabled() },
    geminiTtsPausedUntil: parked.get('gemini-tts') || null,
    geminiSttPausedUntil: parked.get('gemini-stt') || null,
  }
}

async function callGemini<T>(path: string, body: object, parkKey: string): Promise<T> {
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/${path}`, {
    method: 'POST',
    headers: { 'x-goog-api-key': config.geminiKey, 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  })
  if (!response.ok) {
    const text = await response.text().catch(() => '')
    if (response.status === 429) park(parkKey, text)
    throw new AIError(response.status, 'Gemini speech request failed')
  }
  return (await response.json()) as T
}

// ---------- STT ----------
export async function transcribeSpeech(audio: Buffer, mime: string, lang: Lang, names: string[], strict: boolean) {
  let quota = false
  if (config.geminiKey && !isParked('gemini-stt')) {
    try {
      const result = await callGemini<{ output_text?: string; steps?: { type: string; content?: { type: string; text?: string }[] }[] }>(
        'interactions',
        {
          model: config.geminiSttModel,
          input: [{ type: 'audio', mime_type: mime, data: audio.toString('base64') }],
          store: false,
          generation_config: {
            transcription_config: {
              ...(strict ? { language_codes: [LANG[lang]] } : {}),
              custom_vocabulary: ['Memoro', ...names.slice(0, 20)],
            },
          },
        },
        'gemini-stt',
      )
      const output = result.steps
        ?.filter((step) => step.type === 'model_output')
        .flatMap((step) => step.content || [])
        .filter((part) => part.type === 'text')
        .map((part) => part.text)
        .join(' ')
      return String(result.output_text ?? output ?? '').trim()
    } catch (error: any) {
      if (error?.status === 429) quota = true
      else console.warn('[stt] gemini failed', error?.status || error?.name)
    }
  } else if (isParked('gemini-stt')) quota = true
  if (aiEnabled()) return (await transcribe(audio, mime, { language: strict ? lang : undefined, prompt: `Memoro. ${names.join(', ')}.` })).trim()
  throw new SpeechUnavailable(quota ? 'quota' : sttEnabled() ? 'failed' : 'not_configured', parked.get('gemini-stt') || null)
}

// ---------- TTS ----------
async function cached(key: string, ext: string, make: () => Promise<Buffer>, prefix = '') {
  const dir = join(config.dataDir, 'tts-cache')
  const file = join(dir, `${prefix}${createHash('sha256').update(key).digest('hex')}.${ext}`)
  const existing = await readFile(file).catch(() => null)
  if (existing && existing.length > 100) return existing
  const buf = await make()
  await mkdir(dir, { recursive: true })
  await writeFile(file, buf)
  return buf
}

function xmlEscape(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
}

async function azureTts(text: string, lang: Lang, male: boolean, speed: number) {
  const voice = AZURE_VOICES[lang][male ? 'm' : 'f']
  const rate = `${Math.round((Math.max(0.7, Math.min(1.2, speed)) - 1) * 100)}%`
  const ssml = `<speak version="1.0" xml:lang="${LANG[lang]}"><voice name="${voice}"><prosody rate="${rate}">${xmlEscape(text)}</prosody></voice></speak>`
  return cached(`azure|${voice}|${rate}|${text}`, 'mp3', async () => {
    if (isParked('azure-tts')) throw new AIError(429, 'Azure TTS paused (quota)')
    const r = await fetch(`https://${config.azureSpeechRegion}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': config.azureSpeechKey,
        'Content-Type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
        'User-Agent': 'memoro',
      },
      body: ssml,
      signal: AbortSignal.timeout(20_000),
    })
    if (r.status === 429) park('azure-tts', '')
    if (!r.ok) throw new AIError(r.status, 'Azure TTS failed')
    return Buffer.from(await r.arrayBuffer())
  })
}

async function geminiTts(text: string, lang: Lang) {
  return cached(JSON.stringify([config.geminiTtsModel, config.geminiVoice, lang, text, 'natural']), 'wav', async () => {
    if (isParked('gemini-tts')) throw new AIError(429, 'Gemini TTS paused (quota)')
    const result = await callGemini<{ candidates?: { content?: { parts?: { inlineData?: { data: string; mimeType?: string } }[] } }[] }>(
      `models/${encodeURIComponent(config.geminiTtsModel)}:generateContent`,
      {
        contents: [{ parts: [{ text }] }],
        generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: config.geminiVoice } } } },
      },
      'gemini-tts',
    )
    const part = result.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData
    const raw = Buffer.from(part?.data || '', 'base64')
    if (!raw.length) throw new AIError(502, 'Gemini returned no audio')
    if (raw.subarray(0, 4).toString() === 'RIFF') return raw
    // Gemini usually returns raw 16-bit PCM ("audio/L16;rate=24000") — wrap it in a WAV header.
    const rate = Number(/rate=(\d+)/.exec(part?.mimeType || '')?.[1] || 24000)
    return pcmToWav(raw, rate)
  }, 'gemini-')
}

function pcmToWav(pcm: Buffer, rate: number) {
  const h = Buffer.alloc(44)
  h.write('RIFF', 0)
  h.writeUInt32LE(36 + pcm.length, 4)
  h.write('WAVE', 8)
  h.write('fmt ', 12)
  h.writeUInt32LE(16, 16)
  h.writeUInt16LE(1, 20)
  h.writeUInt16LE(1, 22)
  h.writeUInt32LE(rate, 24)
  h.writeUInt32LE(rate * 2, 28)
  h.writeUInt16LE(2, 32)
  h.writeUInt16LE(16, 34)
  h.write('data', 36)
  h.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([h, pcm])
}

export async function synthesizeSpeech(text: string, lang: Lang, voice: string, speed: number, opts: { male?: boolean } = {}) {
  const order = (process.env.TTS_PROVIDERS || 'azure,gemini,openai').split(',').map((s) => s.trim())
  let quota = false
  for (const p of order) {
    try {
      if (p === 'azure' && azureEnabled()) {
        return { buffer: await azureTts(text, lang, !!opts.male, speed), mime: 'audio/mpeg', provider: 'azure' }
      }
      if (p === 'gemini' && config.geminiKey) {
        return { buffer: await geminiTts(text, lang), mime: 'audio/wav', provider: 'gemini' }
      }
      if (p === 'openai' && aiEnabled()) return { buffer: await speak(text, lang, voice, speed), mime: 'audio/mpeg', provider: 'openai' }
    } catch (e: any) {
      if (e?.status === 429) quota = true
      console.warn(`[tts] ${p} failed`, e?.status || e?.name)
    }
  }
  throw new SpeechUnavailable(quota ? 'quota' : speechEnabled() ? 'failed' : 'not_configured', parked.get('gemini-tts') || parked.get('azure-tts') || null)
}
