import { api, fileToDataUrl } from './api'

let current: HTMLAudioElement | null = null
let currentUtter: SpeechSynthesisUtterance | null = null
const ttsCache = new Map<string, string>()

export function stopSpeaking() {
  if (current) {
    current.pause()
    current = null
  }
  if (currentUtter && 'speechSynthesis' in window) window.speechSynthesis.cancel()
  currentUtter = null
}

const BCP: Record<string, string> = { kk: 'kk-KZ', ru: 'ru-RU', en: 'en-GB' }

function browserSpeak(text: string, lang: string, rate: number, volume: number, onEnd?: () => void): boolean {
  if (!('speechSynthesis' in window)) return false
  const voices = window.speechSynthesis.getVoices()
  const want = BCP[lang] || 'ru-RU'
  const v = voices.find((x) => x.lang === want) || voices.find((x) => x.lang.startsWith(lang)) || (lang === 'kk' ? voices.find((x) => x.lang.startsWith('ru')) : undefined)
  const u = new SpeechSynthesisUtterance(text)
  u.lang = v?.lang || want
  if (v) u.voice = v
  u.rate = rate
  u.volume = volume
  u.onend = () => onEnd?.()
  u.onerror = () => onEnd?.()
  currentUtter = u
  window.speechSynthesis.cancel()
  window.speechSynthesis.speak(u)
  return true
}

export type SpeakResult = 'ai' | 'browser' | 'blocked' | 'none'

/** Speak text: OpenAI TTS via our server (cached) → browser speech synthesis fallback → text only. */
export async function speak(text: string, opts: { lang: string; rate?: number; volume?: number; voice?: string; onStart?: () => void; onEnd?: () => void }): Promise<SpeakResult> {
  stopSpeaking()
  const rate = opts.rate ?? 0.95
  const volume = opts.volume ?? 0.9
  const key = `${opts.lang}|${opts.voice}|${text}`
  try {
    let url = ttsCache.get(key)
    if (!url) {
      const r = await api<Response>('/assistant/tts', { body: { text, lang: opts.lang, voice: opts.voice }, raw: true })
      url = URL.createObjectURL(await r.blob())
      ttsCache.set(key, url)
    }
    const a = new Audio(url)
    a.volume = volume
    a.playbackRate = Math.max(0.75, Math.min(1.25, rate / 0.95))
    current = a
    a.onended = () => opts.onEnd?.()
    a.onerror = () => opts.onEnd?.()
    opts.onStart?.()
    await a.play()
    return 'ai'
  } catch (e: any) {
    if (e?.name === 'NotAllowedError') {
      opts.onEnd?.()
      return 'blocked'
    }
    const ok = browserSpeak(text, opts.lang, rate, volume, opts.onEnd)
    if (ok) {
      opts.onStart?.()
      return 'browser'
    }
    opts.onEnd?.()
    return 'none'
  }
}

// ---------- recording ----------
export function pickMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined
  for (const m of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'])
    if (MediaRecorder.isTypeSupported?.(m)) return m
  return undefined
}

export type Recorder = { stop: () => Promise<{ dataUrl: string; ms: number }>; cancel: () => void; level: () => number }

export async function startRecording(): Promise<Recorder> {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error('unsupported')
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
  const mime = pickMime()
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined)
  const chunks: Blob[] = []
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
  const t0 = Date.now()
  rec.start(250)
  // simple input level meter for the listening animation
  let analyser: AnalyserNode | null = null
  let ctx: AudioContext | null = null
  try {
    ctx = new AudioContext()
    analyser = ctx.createAnalyser()
    analyser.fftSize = 256
    ctx.createMediaStreamSource(stream).connect(analyser)
  } catch {}
  const buf = new Uint8Array(128)
  const cleanup = () => {
    stream.getTracks().forEach((t) => t.stop())
    ctx?.close().catch(() => {})
  }
  return {
    level: () => {
      if (!analyser) return 0
      analyser.getByteTimeDomainData(buf)
      let s = 0
      for (const v of buf) s += Math.abs(v - 128)
      return Math.min(1, s / buf.length / 30)
    },
    cancel: () => {
      try {
        rec.stop()
      } catch {}
      cleanup()
    },
    stop: () =>
      new Promise((resolve, reject) => {
        rec.onstop = async () => {
          cleanup()
          const blob = new Blob(chunks, { type: (rec.mimeType || mime || 'audio/webm').split(';')[0] })
          try {
            resolve({ dataUrl: await fileToDataUrl(blob), ms: Date.now() - t0 })
          } catch (e) {
            reject(e)
          }
        }
        rec.stop()
      }),
  }
}
