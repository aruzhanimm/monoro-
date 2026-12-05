import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { config } from '../config.ts'

const BASE = 'https://api.openai.com/v1'
export const aiEnabled = () => !!config.openaiKey

export class AIError extends Error {
  status: number
  constructor(status: number, msg: string) {
    super(msg)
    this.status = status
  }
}

async function call(path: string, init: RequestInit, timeoutMs = 30000) {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), timeoutMs)
  try {
    const r = await fetch(`${BASE}${path}`, {
      ...init,
      signal: ctl.signal,
      headers: { Authorization: `Bearer ${config.openaiKey}`, ...(init.headers || {}) },
    })
    if (!r.ok) {
      const text = await r.text().catch(() => '')
      throw new AIError(r.status, `OpenAI ${path} ${r.status}: ${text.slice(0, 300)}`)
    }
    return r
  } finally {
    clearTimeout(t)
  }
}

export type ChatMessage =
  | { role: 'system' | 'user' | 'assistant'; content: any; tool_calls?: any[] }
  | { role: 'tool'; tool_call_id: string; content: string }

export type ChatRequest = { model?: string; messages: ChatMessage[]; tools?: any[]; temperature?: number; max_tokens?: number; tool_choice?: any }
export type ChatReply = { role: 'assistant'; content: string | null; tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[] }

export async function chat(body: ChatRequest): Promise<ChatReply> {
  const r = await call('/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: body.model || config.chatModel, temperature: 0.3, max_tokens: 400, ...body }),
  })
  const data = (await r.json()) as any
  return data.choices[0].message as ChatReply
}

export async function transcribe(audio: Buffer, mime: string, opts: { language?: string; prompt?: string }) {
  const ext = mime.includes('mp4') || mime.includes('m4a') ? 'mp4' : mime.includes('ogg') ? 'ogg' : mime.includes('wav') ? 'wav' : mime.includes('mpeg') ? 'mp3' : 'webm'
  const tryModel = async (model: string) => {
    const fd = new FormData()
    fd.append('file', new Blob([new Uint8Array(audio)], { type: mime }), `speech.${ext}`)
    fd.append('model', model)
    if (opts.language) fd.append('language', opts.language)
    if (opts.prompt) fd.append('prompt', opts.prompt)
    fd.append('response_format', 'json')
    const r = await call('/audio/transcriptions', { method: 'POST', body: fd }, 45000)
    return ((await r.json()) as any).text as string
  }
  try {
    return await tryModel(config.sttModel)
  } catch (e) {
    // Fallback: whisper-1 has broad language coverage incl. Kazakh.
    if (config.sttModel !== 'whisper-1') return await tryModel('whisper-1')
    throw e
  }
}

const TTS_STYLE: Record<string, string> = {
  kk: 'Speak Kazakh (қазақ тілі) with natural Kazakh pronunciation.',
  ru: 'Speak Russian.',
  en: 'Speak English.',
}

/** Text-to-speech with an on-disk cache (repeated questions are common — saves cost and latency). */
export async function speak(text: string, lang: string, voice = 'coral', speed = 0.95): Promise<Buffer> {
  const dir = join(config.dataDir, 'tts-cache')
  mkdirSync(dir, { recursive: true })
  const key = createHash('sha256').update(`${config.ttsModel}|${voice}|${lang}|${speed}|${text}`).digest('hex')
  const f = join(dir, `${key}.mp3`)
  if (existsSync(f)) return readFileSync(f)
  const isNewTts = config.ttsModel.startsWith('gpt-')
  const r = await call(
    '/audio/speech',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: config.ttsModel,
        voice,
        input: text.slice(0, 1500),
        response_format: 'mp3',
        ...(isNewTts
          ? { instructions: `${TTS_STYLE[lang] || ''} Warm, calm, patient and friendly tone. Speak slowly and clearly with short pauses between sentences, like a kind companion talking to an older person.` }
          : { speed }),
      }),
    },
    45000,
  )
  const buf = Buffer.from(await r.arrayBuffer())
  writeFileSync(f, buf)
  return buf
}
