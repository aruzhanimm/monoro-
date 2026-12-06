import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { randomBytes } from 'node:crypto'

if (existsSync('.env')) process.loadEnvFile('.env')

const dataDir = resolve(process.env.DATA_DIR || './data')
mkdirSync(dataDir, { recursive: true })

function persistentSecret(): string {
  if (process.env.APP_SECRET && process.env.APP_SECRET !== 'change-me-to-a-long-random-string') return process.env.APP_SECRET
  const f = join(dataDir, 'secret.key')
  if (existsSync(f)) return readFileSync(f, 'utf8').trim()
  const s = randomBytes(48).toString('hex')
  writeFileSync(f, s, { mode: 0o600 })
  return s
}

export const config = {
  port: Number(process.env.PORT || 8787),
  prod: process.env.NODE_ENV === 'production',
  dataDir,
  secret: persistentSecret(),
  publicUrl: (process.env.PUBLIC_URL || 'http://localhost:5173').replace(/\/$/, ''),
  openaiKey: process.env.OPENAI_API_KEY || '',
  geminiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  /** Stronger model for "who is this?" photo matching (one request per question). */
  geminiFaceModel: process.env.GEMINI_FACE_MODEL || 'gemini-3.5-flash',
  geminiSttModel: process.env.GEMINI_STT_MODEL || 'gemini-3.5-transcribe',
  geminiTtsModel: process.env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-lite-tts',
  geminiVoice: process.env.GEMINI_VOICE || 'Sulafat',
  azureSpeechKey: process.env.AZURE_SPEECH_KEY || '',
  azureSpeechRegion: process.env.AZURE_SPEECH_REGION || '',
  chatModel: process.env.OPENAI_CHAT_MODEL || 'gpt-4.1-mini',
  visionModel: process.env.OPENAI_VISION_MODEL || process.env.OPENAI_CHAT_MODEL || 'gpt-4.1-mini',
  sttModel: process.env.OPENAI_STT_MODEL || 'gpt-4o-mini-transcribe',
  ttsModel: process.env.OPENAI_TTS_MODEL || 'gpt-4o-mini-tts',
  telegramToken: process.env.TELEGRAM_BOT_TOKEN || '',
  tickMs: Number(process.env.SCHEDULER_TICK_MS || 10000),
  demoEnabled: process.env.DEMO_ENABLED !== '0',
}
