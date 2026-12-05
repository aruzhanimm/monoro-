import { motion, AnimatePresence } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Mic, Square, Send, Camera, Image as ImageIcon, HeartHandshake, Check, Siren, CalendarDays, BellPlus, RefreshCw, Volume2, ShieldCheck, ChevronRight } from 'lucide-react'
import { useT, type Lang } from '../../i18n'
import { useAuth } from '../../lib/auth'
import { api, compressImage } from '../../lib/api'
import { startRecording, stopSpeaking, type Recorder } from '../../lib/voice'
import { useAssistantStatus, useFamily, useEvent, useMemories, useOccAction, signal } from '../../lib/hooks'
import { Helper, Button, Sheet, Badge, useHelperName, cx, useToast } from '../../components/ui'
import { Avatar, Photo } from '../../components/People'
import type { MascotState } from '../../components/Mascot'
import { ContactSheet, useSpeaker, VisitCard } from './parts'

type Msg = { role: 'user' | 'assistant'; text: string; image?: string; ui?: any[]; engine?: string; risk?: string | null; lang?: Lang }

export function Assistant() {
  const { t, lang } = useT()
  const nav = useNavigate()
  const qc = useQueryClient()
  const [sp] = useSearchParams()
  const { user } = useAuth()
  const status = useAssistantStatus()
  const helperName = useHelperName(user?.prefs)
  const toast = useToast()
  const { say, speaking, stop } = useSpeaker()
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [phase, setPhase] = useState<'idle' | 'listening' | 'thinking'>('idle')
  const [text, setText] = useState('')
  const [heard, setHeard] = useState<{ text: string; image?: string } | null>(null)
  const [level, setLevel] = useState(0)
  const [sessionId, setSessionId] = useState<string | undefined>()
  const [camOpen, setCamOpen] = useState(false)
  const [photoOpen, setPhotoOpen] = useState(false)
  const [contact, setContact] = useState<{ open: boolean; memberIds?: string[]; reason?: string }>({ open: false })
  const rec = useRef<Recorder | null>(null)
  const clearTimers = useRef<(() => void) | null>(null)
  const browserRec = useRef<any>(null)
  const pendingImage = useRef<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const ai = status.data?.ai
  const [sttQuota, setSttQuota] = useState(false)
  const sttProviders = (status.data as any)?.speech?.stt
  const serverSpeechRecognition = !sttQuota && (sttProviders ? sttProviders.gemini || sttProviders.openai : status.data?.stt ?? ai)

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [msgs, phase])

  useEffect(() => {
    if (sp.get('listen') === '1' && status.data) startListening()
    return () => {
      rec.current?.cancel()
      browserRec.current?.abort?.()
      clearTimers.current?.()
    }
  }, [status.data])

  async function ask(body: { text: string; image?: string }, fromVoice = false) {
    if (phase === 'thinking') return
    setPhase('thinking')
    stop()
    if (body.text) setMsgs((m) => [...m, { role: 'user', text: body.text!, image: body.image }])
    try {
      const r = await api('/assistant/ask', { body: { ...body, lang, sessionId } })
      if (r.empty) {
        setPhase('idle')
        return
      }
      setSessionId(r.sessionId)
      setMsgs((m) => [...m, { role: 'assistant', text: r.reply, ui: r.ui, engine: r.engine, risk: r.risk, lang: r.lang }])
      setPhase('idle')
      const contactUi = r.ui?.find((u: any) => u.type === 'contact')
      if (contactUi && (r.risk === 'emergency' || r.risk === 'lost')) setContact({ open: true, memberIds: contactUi.memberIds, reason: 'help' })
      if (r.ui?.some((u: any) => u.type === 'reminder_created' || u.type === 'reminder_updated')) {
        for (const key of ['today', 'tasks', 'calendar']) qc.invalidateQueries({ queryKey: [key] })
      }
      say(r.reply, { force: fromVoice, lang: r.lang })
    } catch (e: any) {
      setPhase('idle')
      toast({ title: t(`errors.${e.code}`) || t('common.errorTitle'), tone: 'rose' })
    }
  }

  function confirmTranscript(transcript: string) {
    const image = pendingImage.current || undefined
    pendingImage.current = null
    if (transcript.trim()) setHeard({ text: transcript.trim(), image })
    else toast({ title: t('errors.stt_failed'), tone: 'rose' })
    setPhase('idle')
  }

  async function startListening() {
    if (phase === 'listening') return stopListening()
    if (phase === 'thinking') return
    stopSpeaking()
    signal('voice_used')
    if (serverSpeechRecognition) {
      try {
        rec.current = await startRecording()
        setPhase('listening')
        const tick = setInterval(() => setLevel(rec.current?.level() || 0), 120)
        const auto = setTimeout(() => stopListening(), 20000)
        clearTimers.current = () => {
          clearInterval(tick)
          clearTimeout(auto)
        }
      } catch (e: any) {
        pendingImage.current = null
        toast({ title: e?.name === 'NotAllowedError' ? t('assistant.micDenied') : t('assistant.micUnsupported'), tone: 'rose' })
      }
      return
    }
    // Basic mode: browser speech recognition if available
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!SR) {
      toast({ title: t('errors.voice_needs_ai'), tone: 'sun' })
      return
    }
    const r = new SR()
    r.lang = { kk: 'kk-KZ', ru: 'ru-RU', en: 'en-US' }[lang]
    r.interimResults = false
    r.onresult = (e: any) => {
      confirmTranscript(e.results[0][0].transcript)
    }
    r.onerror = () => {
      pendingImage.current = null
      toast({ title: t('errors.stt_failed'), tone: 'rose' })
    }
    r.onend = () => {
      if (browserRec.current === r) browserRec.current = null
      pendingImage.current = null
      setPhase((p) => (p === 'listening' ? 'idle' : p))
    }
    browserRec.current = r
    setPhase('listening')
    r.start()
  }

  async function stopListening() {
    if (browserRec.current) {
      browserRec.current.stop()
      browserRec.current = null
      return
    }
    const r = rec.current
    if (!r) return
    rec.current = null
    clearTimers.current?.()
    setLevel(0)
    try {
      const { dataUrl, ms } = await r.stop()
      if (ms < 500) {
        pendingImage.current = null
        setPhase('idle')
        return
      }
      setPhase('thinking')
      const { transcript } = await api<{ transcript: string }>('/assistant/transcribe', { body: { audio: dataUrl, lang, strictLang: true } })
      confirmTranscript(transcript)
    } catch (e: any) {
      pendingImage.current = null
      setPhase('idle')
      if (e?.code === 'stt_quota') {
        setSttQuota(true)
        toast({ title: t('errors.stt_quota'), tone: 'sun' })
      } else toast({ title: t('errors.stt_failed'), tone: 'rose' })
    }
  }

  const mstate: MascotState = phase === 'listening' ? 'listening' : phase === 'thinking' ? 'thinking' : speaking ? 'speaking' : msgs.length ? 'idle' : 'greeting'
  const examples = ['ex1', 'ex2', 'ex3', 'ex4', 'ex5', 'ex6']

  return (
    <div className="h-dvh flex flex-col bg-bg">
      <div className="max-w-xl w-full mx-auto px-4 pt-safe">
        <div className="flex items-center gap-3 pt-4">
          <button onClick={() => nav(-1)} className="w-12 h-12 rounded-2xl bg-surface hairline grid place-items-center shrink-0" aria-label={t('common.back')}>
            <ArrowLeft />
          </button>
          <div className="flex-1 font-extrabold text-xl truncate">{t('assistant.title', { name: helperName })}</div>
          {status.data && !ai && <Badge tone="sun">{t('assistant.basicMode')}</Badge>}
        </div>
      </div>

      <div ref={listRef} className="flex-1 overflow-y-auto">
        <div className="max-w-xl mx-auto px-4">
          <div className={cx('flex flex-col items-center transition-all', msgs.length ? 'pt-2' : 'pt-6')}>
            <Helper prefs={user?.prefs} state={mstate} size={msgs.length ? 140 : 210} level={level} />
            <div className="text-lg font-extrabold text-ink-2 mt-1" aria-live="polite">
              {phase === 'listening' ? t('assistant.listening') : phase === 'thinking' ? t('assistant.thinking') : speaking ? t('assistant.speaking') : !msgs.length ? t('assistant.idle') : ''}
            </div>
          </div>

          {!msgs.length && (
            <div className="mt-5">
              <div className="text-sm font-extrabold text-muted uppercase tracking-wide mb-2 text-center">{t('assistant.examples')}</div>
              <div className="flex flex-wrap gap-2 justify-center">
                {examples.map((k) => (
                  <button key={k} onClick={() => { signal('text_used'); ask({ text: t(`assistant.${k}`) }) }} className="px-4 py-2.5 rounded-full bg-surface hairline font-bold text-[0.95rem] active:scale-95 transition">
                    {t(`assistant.${k}`)}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-col gap-3 py-4">
            <AnimatePresence initial={false}>
              {msgs.map((m, i) => (
                <motion.div key={i} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className={cx('flex flex-col gap-2', m.role === 'user' ? 'items-end' : 'items-start')}>
                  {m.image && <img src={m.image} alt="" className="w-44 rounded-2xl hairline" />}
                  <div className={cx('max-w-[88%] px-4 py-3 rounded-[22px] text-[1.15rem] font-semibold leading-snug', m.role === 'user' ? 'bg-primary text-primary-ink rounded-br-md' : 'bg-surface hairline rounded-bl-md')}>
                    {m.text}
                    {m.role === 'assistant' && (
                      <div className="flex items-center gap-2 mt-2">
                        <button onClick={() => { say(m.text, { force: true, lang: m.lang }); signal('replay_audio') }} className="inline-flex items-center gap-1 text-primary font-extrabold text-sm">
                          <Volume2 size={16} /> {t('common.listen')}
                        </button>
                        {m.engine === 'safety' && (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-muted">
                            <ShieldCheck size={14} /> {t('assistant.safety')}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  {m.ui?.map((u, k) => <UiAction key={k} u={u} onContact={(ids, reason) => setContact({ open: true, memberIds: ids, reason })} />)}
                </motion.div>
              ))}
            </AnimatePresence>
            {phase === 'thinking' && (
              <div className="flex gap-1.5 px-4 py-4 bg-surface hairline rounded-[22px] w-fit">
                {[0, 1, 2].map((i) => (
                  <motion.span key={i} className="w-2.5 h-2.5 rounded-full bg-primary" animate={{ opacity: [0.2, 1, 0.2], y: [0, -3, 0] }} transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15 }} />
                ))}
              </div>
            )}
          </div>
          <p className="text-xs text-muted text-center pb-3">{t('assistant.aiNote')}</p>
        </div>
      </div>

      <div className="border-t border-line bg-surface/95 backdrop-blur pb-safe">
        <div className="max-w-xl mx-auto px-4 pt-3 flex flex-col gap-3">
          <div className="grid grid-cols-3 gap-2">
            <ActionChip icon={Camera} label={t('assistant.camera')} onClick={() => setCamOpen(true)} tone="sky" />
            <ActionChip icon={ImageIcon} label={t('assistant.photo')} onClick={() => setPhotoOpen(true)} tone="peach" />
            <ActionChip icon={HeartHandshake} label={t('assistant.contact')} onClick={() => setContact({ open: true })} tone="lavender" />
          </div>
          <div className="flex items-center gap-3">
            <form
              className="flex-1 flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                if (!text.trim() || phase === 'thinking') return
                signal('text_used')
                ask({ text: text.trim() })
                setText('')
              }}
            >
              <input className="field !rounded-full" value={text} onChange={(e) => setText(e.target.value)} placeholder={t('assistant.typeHere')} enterKeyHint="send" />
              {text && (
                <button disabled={phase === 'thinking'} className="w-12 h-12 rounded-full bg-primary-soft text-primary grid place-items-center shrink-0 disabled:opacity-50" aria-label={t('common.send')}>
                  <Send size={20} />
                </button>
              )}
            </form>
            <motion.button
              whileTap={{ scale: 0.94 }}
              onClick={startListening}
              disabled={phase === 'thinking' || status.isPending}
              className={cx('w-20 h-20 rounded-full grid place-items-center shrink-0 shadow-lift relative disabled:opacity-60', phase === 'listening' ? 'bg-rose text-white' : 'bg-primary text-primary-ink')}
              aria-label={phase === 'listening' ? t('assistant.tapToStop') : t('assistant.tapToTalk')}
            >
              {phase === 'listening' && <motion.span className="absolute inset-0 rounded-full bg-rose" animate={{ scale: [1, 1.35 + level * 0.4], opacity: [0.5, 0] }} transition={{ duration: 1.1, repeat: Infinity }} />}
              {phase === 'listening' ? <Square size={30} className="relative" /> : <Mic size={36} className="relative" />}
            </motion.button>
          </div>
          <div className="text-center text-sm font-bold text-muted -mt-1 pb-1">{phase === 'listening' ? t('assistant.tapToStop') : t('assistant.tapToTalk')}</div>
        </div>
      </div>

      <CameraSheet
        open={camOpen}
        onClose={() => setCamOpen(false)}
        onAsk={(image, question) => {
          setCamOpen(false)
          ask({ text: question || t('assistant.whatIsThis'), image })
        }}
        onVoice={(image) => {
          setCamOpen(false)
          pendingImage.current = image
          startListening()
        }}
        voice={!!serverSpeechRecognition}
      />
      <Sheet open={!!heard} onClose={() => setHeard(null)} title={t('interaction.heardTitle')}>
        {heard && (
          <div className="flex flex-col gap-3">
            <label className="font-bold" htmlFor="heard-question">{t('interaction.heardEdit')}</label>
            <textarea id="heard-question" className="field min-h-24" value={heard.text} onChange={(e) => setHeard({ ...heard, text: e.target.value })} />
            <Button size="lg" icon={Check} disabled={!heard.text.trim()} onClick={() => {
              setHeard(null)
              ask({ text: heard.text.trim(), image: heard.image }, true)
            }}>{t('interaction.heardSend')}</Button>
            <Button variant="soft" icon={Mic} onClick={() => {
              pendingImage.current = heard.image || null
              setHeard(null)
              startListening()
            }}>{t('interaction.heardRetry')}</Button>
          </div>
        )}
      </Sheet>
      <PhotoPicker open={photoOpen} onClose={() => setPhotoOpen(false)} onPick={(name) => { setPhotoOpen(false); ask({ text: `${t('assistant.photo')}: ${name}` }) }} />
      <ContactSheet open={contact.open} onClose={() => setContact({ open: false })} memberIds={contact.memberIds} reason={contact.reason} />
    </div>
  )
}

function ActionChip({ icon: Icon, label, onClick, tone }: { icon: any; label: string; onClick: () => void; tone: string }) {
  return (
    <button onClick={onClick} className="min-h-16 rounded-2xl flex flex-col items-center justify-center gap-1 font-extrabold text-[0.8rem] leading-tight text-center px-1" style={{ background: `var(--${tone}-soft)` }}>
      <Icon size={22} />
      {label}
    </button>
  )
}

function UiAction({ u, onContact }: { u: any; onContact: (ids?: string[], reason?: string) => void }) {
  const { t } = useT()
  const nav = useNavigate()
  const fam = useFamily()
  const act = useOccAction()
  const ev = useEvent(u.type === 'show_event' ? u.eventId : undefined)
  const mems = useMemories()
  const [done, setDone] = useState(false)
  if (u.type === 'show_member') {
    const m = fam.data?.members.find((x) => x.id === u.memberId)
    if (!m) return null
    return (
      <button onClick={() => nav(`/p/family/${m.id}`)} className="card p-3 flex items-center gap-3 w-full max-w-sm text-left">
        <Avatar src={m.photo} name={m.name} size={u.photo ? 96 : 64} />
        <div className="flex-1">
          <div className="text-lg font-extrabold">{m.name}</div>
          <div className="text-muted font-bold">{t(`rel.${m.relation}`)}</div>
        </div>
        <ChevronRight className="text-muted" />
      </button>
    )
  }
  if (u.type === 'show_event' && ev.data) return <div className="w-full max-w-sm"><VisitCard ev={ev.data.event} /></div>
  if (u.type === 'show_family')
    return (
      <div className="flex gap-2 overflow-x-auto no-scrollbar max-w-full">
        {fam.data?.members.map((m) => (
          <button key={m.id} onClick={() => nav(`/p/family/${m.id}`)} className="flex flex-col items-center gap-1 shrink-0 w-20">
            <Avatar src={m.photo} name={m.name} size={64} />
            <span className="text-sm font-bold truncate w-full text-center">{m.name}</span>
          </button>
        ))}
      </div>
    )
  if (u.type === 'show_memory') {
    const m = mems.data?.memories.find((x) => x.id === u.memoryId)
    if (!m) return null
    return (
      <button onClick={() => nav('/p/memories')} className="card overflow-hidden w-full max-w-sm text-left">
        <Photo src={m.photo} className="aspect-[16/9] w-full" />
        <div className="p-3 font-extrabold">{m.title}</div>
      </button>
    )
  }
  if (u.type === 'confirm_task')
    return done ? (
      <div className="rounded-2xl bg-mint-soft text-[#2f8a62] font-extrabold px-4 py-3 flex items-center gap-2">
        <Check /> {t('reminder.thanks')}
      </div>
    ) : (
      <Button size="lg" icon={Check} loading={act.isPending} onClick={() => act.mutate({ id: u.occurrenceId, action: 'done' }, { onSuccess: () => setDone(true) })}>
        {t('assistant.confirmTask')}
      </Button>
    )
  if (u.type === 'contact') return <Button size="lg" variant="soft" icon={HeartHandshake} onClick={() => onContact(u.memberIds, u.reason)}>{t('assistant.contact')}</Button>
  if (u.type === 'emergency')
    return (
      <a href="tel:112" className="rounded-[22px] bg-rose text-white px-5 py-4 font-extrabold text-xl flex items-center gap-3">
        <Siren /> {t('contact.emergency')}
      </a>
    )
  if (u.type === 'reminder_created' || u.type === 'reminder_updated') return (
    <Button variant="soft" icon={BellPlus} onClick={() => nav(u.date ? `/p/day?date=${encodeURIComponent(u.date)}` : '/p/day')}>
      {t(u.type === 'reminder_updated' ? 'common.saved' : 'assistant.reminderCreated')} {u.time && `· ${u.time}`}
    </Button>
  )
  if (u.type === 'show_schedule')
    return (
      <Button size="sm" variant="ghost" icon={CalendarDays} onClick={() => nav('/p/day')}>
        {t('home.seeDay')}
      </Button>
    )
  return null
}

function CameraSheet({ open, onClose, onAsk, onVoice, voice }: { open: boolean; onClose: () => void; onAsk: (img: string, q?: string) => void; onVoice: (img: string) => void; voice: boolean }) {
  const { t } = useT()
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [shot, setShot] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [q, setQ] = useState('')
  useEffect(() => {
    if (!open) {
      streamRef.current?.getTracks().forEach((tr) => tr.stop())
      streamRef.current = null
      setShot(null)
      setErr(null)
      setQ('')
      return
    }
    // Camera turns on only now, because the person asked — and the stream stops as soon as the sheet closes.
    ;(async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false })
        streamRef.current = s
        if (videoRef.current) {
          videoRef.current.srcObject = s
          await videoRef.current.play().catch(() => {})
        }
      } catch {
        setErr(t('assistant.camDenied'))
      }
    })()
    return () => {
      streamRef.current?.getTracks().forEach((tr) => tr.stop())
    }
  }, [open])
  async function capture() {
    const v = videoRef.current
    if (!v || !v.videoWidth) return
    const c = document.createElement('canvas')
    const s = Math.min(1, 1024 / Math.max(v.videoWidth, v.videoHeight))
    c.width = v.videoWidth * s
    c.height = v.videoHeight * s
    c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height)
    setShot(c.toDataURL('image/jpeg', 0.8))
    streamRef.current?.getTracks().forEach((tr) => tr.stop())
  }
  return (
    <Sheet open={open} onClose={onClose} title={t('assistant.camera')}>
      <div className="flex flex-col gap-3">
        <div className="relative rounded-[24px] overflow-hidden bg-black aspect-[3/4] max-h-[50dvh] w-full">
          {shot ? <img src={shot} alt="" className="w-full h-full object-cover" /> : <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />}
          <div className="absolute top-3 left-3 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/60 text-white text-xs font-bold">
            <span className={cx('w-2 h-2 rounded-full', shot ? 'bg-white/60' : 'bg-rose animate-pulse')} /> {shot ? '' : 'CAMERA ON'}
          </div>
          {err && !shot && <div className="absolute inset-0 grid place-items-center text-white text-center p-6 font-bold">{err}</div>}
        </div>
        {!shot ? (
          <>
            <div className="text-center text-muted font-bold">{t('assistant.cameraHint')}</div>
            <Button size="xl" icon={Camera} onClick={capture} disabled={!!err}>
              {t('assistant.takePhoto')}
            </Button>
            <Button variant="surface" icon={ImageIcon} onClick={() => fileRef.current?.click()}>
              {t('assistant.fromGallery')}
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              capture="environment"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0]
                if (f) setShot(await compressImage(f, 1024, 0.8))
              }}
            />
          </>
        ) : (
          <>
            <input className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('assistant.whatIsThis')} />
            <div className="grid grid-cols-2 gap-2">
              <Button size="lg" icon={Send} onClick={() => onAsk(shot, q)}>
                {t('assistant.askAbout')}
              </Button>
              {voice ? (
                <Button size="lg" variant="soft" icon={Mic} onClick={() => onVoice(shot)}>
                  {t('assistant.tapToTalk')}
                </Button>
              ) : (
                <Button size="lg" variant="surface" icon={RefreshCw} onClick={() => setShot(null)}>
                  {t('assistant.retake')}
                </Button>
              )}
            </div>
          </>
        )}
      </div>
    </Sheet>
  )
}

function PhotoPicker({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (name: string) => void }) {
  const { t } = useT()
  const fam = useFamily()
  return (
    <Sheet open={open} onClose={onClose} title={t('assistant.photo')}>
      <div className="grid grid-cols-3 gap-3">
        {fam.data?.members.map((m) => (
          <button key={m.id} onClick={() => onPick(m.name)} className="flex flex-col items-center gap-1.5">
            <Avatar src={m.photo} name={m.name} size={88} />
            <span className="font-extrabold">{m.name}</span>
            <span className="text-xs text-muted -mt-1">{t(`rel.${m.relation}`)}</span>
          </button>
        ))}
      </div>
    </Sheet>
  )
}
