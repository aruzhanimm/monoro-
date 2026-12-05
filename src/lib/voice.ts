import { api, fileToDataUrl } from './api'

let current: HTMLAudioElement | null = null
let currentUtter: SpeechSynthesisUtterance | null = null
let owner: symbol | undefined
let finishSpeech: (() => void) | undefined
let speechId = 0
const ttsCache = new Map<string, string>()

export function stopSpeaking(speaker?: symbol) {
  if (speaker !== undefined && owner !== speaker) return
  speechId++
  const finish = finishSpeech
  finishSpeech = undefined
  owner = undefined
  if (current) {
    current.pause()
    current = null
  }
  if (currentUtter && 'speechSynthesis' in window) window.speechSynthesis.cancel()
  currentUtter = null
  finish?.()
}

const BCP: Record<string, string> = { kk: 'kk-KZ', ru: 'ru-RU', en: 'en-GB' }

function browserSpeak(text: string, lang: string, rate: number, volume: number, onEnd?: () => void): boolean {
  if (!('speechSynthesis' in window)) return false
  const voices = window.speechSynthesis.getVoices()
  const want = BCP[lang] || 'ru-RU'
  // Prefer the most natural voice the phone has for this language (neural / enhanced / Google voices).
  const score = (x: SpeechSynthesisVoice) =>
    (x.lang === want ? 4 : 0) + (/natural|neural|premium|enhanced|siri|google/i.test(x.name) ? 3 : 0) + (x.localService ? 1 : 0)
  const v = voices.filter((x) => x.lang.replace('_', '-').toLowerCase().startsWith(lang)).sort((a, b) => score(b) - score(a))[0]
  if (!v) return false
  const u = new SpeechSynthesisUtterance(text)
  u.lang = v.lang
  u.voice = v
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

/** Speak with the configured provider, then try a browser voice in the same language. */
export async function speak(text: string, opts: { lang: string; rate?: number; volume?: number; voice?: string; owner?: symbol; onStart?: () => void; onEnd?: () => void }): Promise<SpeakResult> {
  stopSpeaking()
  owner = opts.owner
  const id = speechId
  const finish = () => {
    if (speechId !== id) return
    finishSpeech = undefined
    opts.onEnd?.()
  }
  const rate = opts.rate ?? 0.95
  const volume = opts.volume ?? 0.9
  const key = `${opts.lang}|${opts.voice}|${text}`
  try {
    let url = ttsCache.get(key)
    if (!url) {
      const r = await api<Response>('/assistant/tts', { body: { text, lang: opts.lang, voice: opts.voice }, raw: true })
      url = URL.createObjectURL(await r.blob())
      ttsCache.set(key, url)
      if (ttsCache.size > 48) {
        const oldest = ttsCache.keys().next().value!
        URL.revokeObjectURL(ttsCache.get(oldest)!)
        ttsCache.delete(oldest)
      }
    }
    if (id !== speechId) return 'none'
    const a = new Audio(url)
    a.volume = volume
    a.playbackRate = Math.max(0.75, Math.min(1.25, rate / 0.95))
    current = a
    a.onended = finish
    a.onerror = finish
    finishSpeech = opts.onEnd
    opts.onStart?.()
    await a.play()
    return 'ai'
  } catch (e: any) {
    if (id !== speechId) return 'none'
    if (e?.name === 'NotAllowedError') {
      finish()
      return 'blocked'
    }
    if (e?.code === 'tts_quota') window.dispatchEvent(new CustomEvent('esim:voice-fallback', { detail: 'tts_quota' }))
    const ok = browserSpeak(text, opts.lang, rate, volume, finish)
    if (ok) {
      opts.onStart?.()
      finishSpeech = opts.onEnd
      return 'browser'
    }
    finish()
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

async function forSpeech(blob: Blob, context: AudioContext | null) {
  if (!context || typeof OfflineAudioContext === 'undefined') return blob
  try {
    const decoded = await context.decodeAudioData(await blob.arrayBuffer())
    const rate = 16_000
    const render = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * rate)), rate)
    const source = render.createBufferSource()
    source.buffer = decoded
    source.connect(render.destination)
    source.start()
    const samples = (await render.startRendering()).getChannelData(0)
    const bytes = new ArrayBuffer(44 + samples.length * 2)
    const view = new DataView(bytes)
    view.setUint32(0, 0x52494646)
    view.setUint32(4, bytes.byteLength - 8, true)
    view.setUint32(8, 0x57415645)
    view.setUint32(12, 0x666d7420)
    view.setUint32(16, 16, true)
    view.setUint16(20, 1, true)
    view.setUint16(22, 1, true)
    view.setUint32(24, rate, true)
    view.setUint32(28, rate * 2, true)
    view.setUint16(32, 2, true)
    view.setUint16(34, 16, true)
    view.setUint32(36, 0x64617461)
    view.setUint32(40, samples.length * 2, true)
    samples.forEach((sample, i) => view.setInt16(44 + i * 2, Math.min(32767, Math.max(-32768, sample * 32768)), true))
    return new Blob([bytes], { type: 'audio/wav' })
  } catch {
    return blob
  }
}

export async function startRecording(): Promise<Recorder> {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error('unsupported')
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
  const mime = pickMime()
  let rec: MediaRecorder
  try {
    rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined)
    rec.start(250)
  } catch (error) {
    stream.getTracks().forEach((track) => track.stop())
    throw error
  }
  const chunks: Blob[] = []
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
  const t0 = Date.now()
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
          stream.getTracks().forEach((track) => track.stop())
          const ms = Date.now() - t0
          const blob = new Blob(chunks, { type: (rec.mimeType || mime || 'audio/webm').split(';')[0] })
          try {
            resolve({ dataUrl: await fileToDataUrl(await forSpeech(blob, ctx)), ms })
          } catch (e) {
            reject(e)
          } finally {
            cleanup()
          }
        }
        rec.onerror = (error) => { cleanup(); reject(error) }
        try { rec.stop() } catch (error) { cleanup(); reject(error) }
      }),
  }
}
