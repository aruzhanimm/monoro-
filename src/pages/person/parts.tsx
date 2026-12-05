import { motion, AnimatePresence } from 'framer-motion'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Sun, Moon, Sunrise, Sunset, Volume2, Square, Mic, Phone, PhoneCall, MessageSquareText, LifeBuoy, Check, Clock, ChevronRight, HeartHandshake, MapPin, Siren } from 'lucide-react'
import { useT, type Lang } from '../../i18n'
import { useAuth } from '../../lib/auth'
import { speak, stopSpeaking } from '../../lib/voice'
import { fmtTime, fmtWeekday, fmtDayMonth, partOfDay, whoPhrase } from '../../lib/format'
import { useFamily, useNow, useOccAction, signal } from '../../lib/hooks'
import { api } from '../../lib/api'
import { Button, Card, CATEGORY, IconBubble, Sheet, StatusPill, cx, Helper, useHelperName, useToast, Badge } from '../../components/ui'
import { Avatar, Photo } from '../../components/People'
import type { Ev, Occurrence, Member } from '../../lib/types'
import type { MascotState } from '../../components/Mascot'

export function useSpeaker() {
  const { user } = useAuth()
  const { lang } = useT()
  const [speaking, setSpeaking] = useState(false)
  const owner = useRef(Symbol('speaker')).current
  const p = user?.prefs
  const say = useCallback(
    async (text: string, opts: { force?: boolean; lang?: Lang } = {}) => {
      if (!p?.voiceEnabled && !opts.force) return 'none'
      return speak(text, { lang: opts.lang || lang, rate: p?.speechRate, volume: p?.volume, voice: p?.voice, owner, onStart: () => setSpeaking(true), onEnd: () => setSpeaking(false) })
    },
    [lang, p?.voiceEnabled, p?.speechRate, p?.volume, p?.voice, owner],
  )
  useEffect(() => () => stopSpeaking(owner), [owner])
  const stop = useCallback(() => {
    stopSpeaking(owner)
    setSpeaking(false)
  }, [owner])
  return { speaking, say, stop }
}

export function ListenButton({ text, className, big }: { text: string; className?: string; big?: boolean }) {
  const { t } = useT()
  const { speaking, say, stop } = useSpeaker()
  return (
    <Button
      variant="soft"
      size={big ? 'lg' : 'md'}
      icon={speaking ? Square : Volume2}
      className={className}
      onClick={(e) => {
        e.stopPropagation()
        if (speaking) stop()
        else {
          say(text, { force: true })
          signal('replay_audio')
        }
      }}
    >
      {speaking ? t('common.stop') : t('common.listen')}
    </Button>
  )
}

const POD_ICON = { morning: Sunrise, afternoon: Sun, evening: Sunset, night: Moon }

export function DayClock({ compact = false }: { compact?: boolean }) {
  const { lang, t } = useT()
  const now = useNow(10_000)
  const pod = partOfDay(now)
  const Icon = POD_ICON[pod]
  const grad = { morning: 'from-[#fff3d9] to-[#ffe2cf]', afternoon: 'from-[#e3f3ff] to-[#e6f7ee]', evening: 'from-[#ffe4d6] to-[#ece4fb]', night: 'from-[#e2e3f7] to-[#d9e6f5]' }[pod]
  return (
    <div className={cx('relative overflow-hidden rounded-[28px] hairline bg-gradient-to-br', grad, compact ? 'p-4' : 'p-5')}>
      <div className="absolute -right-6 -top-6 opacity-80">
        <motion.div animate={{ rotate: pod === 'night' ? 0 : 360 }} transition={{ duration: 60, repeat: Infinity, ease: 'linear' }}>
          <Icon size={compact ? 90 : 120} strokeWidth={1.2} className="text-[#e0a83a]" />
        </motion.div>
      </div>
      <div className="relative">
        <div className="text-[0.95rem] font-extrabold text-ink-2 uppercase tracking-wide">{t(`dayPart.${pod}`)}</div>
        <div className={cx('font-display font-semibold leading-none mt-1 text-[#1d2a23]', compact ? 'text-[2rem]' : 'text-[2.6rem]')}>{fmtWeekday(now, lang)}</div>
        <div className="flex items-end gap-3 mt-2 text-[#1d2a23]">
          <div className={cx('font-extrabold', compact ? 'text-xl' : 'text-2xl')}>{fmtDayMonth(now, lang)}</div>
          <div className={cx('ml-auto shrink-0 whitespace-nowrap font-black tabular-nums', compact ? 'text-3xl' : 'text-[2.6rem] leading-none')}>{fmtTime(now, lang)}</div>
        </div>
      </div>
    </div>
  )
}

export function HelperBubble({ text, state = 'idle', size = 150, autoSay = false }: { text: string; state?: MascotState; size?: number; autoSay?: boolean }) {
  const { user } = useAuth()
  const { lang, t } = useT()
  const { speaking, say, stop } = useSpeaker()
  useEffect(() => {
    if (!autoSay || !user?.prefs.autoSpeak) return
    const k = `esim.greeted.${user.id}.${lang}.${new Date().toDateString()}`
    try {
      if (sessionStorage.getItem(k)) return
      sessionStorage.setItem(k, '1')
    } catch {}
    say(text)
  }, [autoSay, user?.id, user?.prefs.autoSpeak, lang])
  return (
    <div className="flex items-end gap-2">
      <button onClick={() => (speaking ? stop() : say(text, { force: true }))} className="shrink-0 -mb-2" aria-label="helper">
        <Helper prefs={user?.prefs} state={speaking ? 'speaking' : state} size={size} />
      </button>
      <motion.div initial={{ opacity: 0, scale: 0.9, x: -10 }} animate={{ opacity: 1, scale: 1, x: 0 }} className="relative card px-4 py-3.5 mb-6 flex-1 !rounded-[24px] !rounded-bl-md">
        <p className="text-[1.15rem] font-bold leading-snug">{text}</p>
        <button onClick={() => (speaking ? stop() : say(text, { force: true }))} className="mt-2 inline-flex items-center gap-1.5 text-primary font-extrabold text-sm" aria-label={t(speaking ? 'common.stop' : 'common.listen')}>
          {speaking ? <Square size={16} /> : <Volume2 size={16} />}
        </button>
      </motion.div>
    </div>
  )
}

export function VisitCard({ ev, big }: { ev: Ev; big?: boolean }) {
  const { t, lang } = useT()
  const nav = useNavigate()
  const who = ev.host ? whoPhrase(ev.host, t) : null
  return (
    <Card onClick={() => nav(`/p/event/${ev.id}`)} className={cx('p-4 flex items-center gap-4 overflow-hidden relative', big && 'p-5')}>
      <div className="absolute inset-y-0 left-0 w-1.5 bg-sun" />
      {ev.host ? <Avatar src={ev.host.photo} name={ev.host.name} size={big ? 92 : 72} ring /> : <IconBubble icon={HeartHandshake} tone="sun" size={big ? 80 : 64} />}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-extrabold text-muted uppercase">{t('home.visitTitle')}</span>
          <StatusPill status={ev.status} />
        </div>
        <div className={cx('font-extrabold leading-snug mt-1', big ? 'text-[1.35rem]' : 'text-lg')}>
          {who ? t('home.visitToday', { time: fmtTime(ev.startsAt, lang), who }) : `${fmtTime(ev.startsAt, lang)} · ${ev.title}`}
        </div>
        {ev.location && (
          <div className="text-muted flex items-center gap-1 mt-0.5">
            <MapPin size={14} /> {ev.location}
          </div>
        )}
      </div>
      <ChevronRight className="text-muted" />
    </Card>
  )
}

export function TaskCard({ occ, big, hero }: { occ: Occurrence; big?: boolean; hero?: boolean }) {
  const { t, lang } = useT()
  const act = useOccAction()
  const nav = useNavigate()
  const toast = useToast()
  const meta = CATEGORY[occ.task.category] || CATEGORY.personal
  const done = occ.status === 'done' || occ.status === 'caregiver_confirmed'
  const actionable = ['pending', 'snoozed', 'scheduled', 'missed', 'needs_help'].includes(occ.status) && !occ.virtual && occ.scheduledAt - Date.now() < 3 * 3600e3
  const run = (action: string) =>
    act.mutate(
      { id: occ.id, action },
      {
        onSuccess: () => toast({ title: action === 'done' ? t('reminder.thanks') : action === 'snooze' ? t('reminder.snoozed') : t('reminder.helpSent'), tone: action === 'help' ? 'rose' : 'mint' }),
        onError: (e: any) => toast({ title: t(`errors.${e.code}`), tone: 'rose' }),
      },
    )
  return (
    <div className={cx('card overflow-hidden', hero ? 'p-5' : 'p-4', done && 'opacity-80')}>
      <button className="flex items-center gap-4 w-full text-left" onClick={() => !occ.virtual && nav(`/p/reminder/${occ.id}`)}>
        {occ.task.photo
          ? <Photo src={occ.task.photo} alt="" className="size-16 shrink-0 rounded-2xl" />
          : <IconBubble icon={meta.icon} tone={meta.tone} size={hero ? 72 : big ? 60 : 52} />}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 text-muted font-extrabold">
            <Clock size={15} /> {fmtTime(occ.scheduledAt, lang)}
            {occ.task.priority === 'high' && <Badge tone="lavender">{t('reminder.priority')}</Badge>}
          </div>
          <div className={cx('font-extrabold leading-snug', hero ? 'text-[1.6rem]' : big ? 'text-xl' : 'text-lg', done && 'line-through decoration-2 decoration-[var(--muted)]')}>{occ.task.title}</div>
          {occ.task.description && (hero || big) && <div className="text-ink-2 mt-0.5">{occ.task.description}</div>}
        </div>
        {done ? (
          <div className="w-11 h-11 rounded-full bg-mint-soft text-[#2f8a62] grid place-items-center shrink-0">
            <Check strokeWidth={3} />
          </div>
        ) : (
          <StatusPill status={occ.status} className="hidden sm:inline-flex" />
        )}
      </button>
      {actionable && !done && (
        <div className={cx('grid gap-2 mt-4', hero ? 'grid-cols-1' : 'grid-cols-[1.4fr_1fr_1fr]')}>
          <Button size={hero ? 'xl' : 'lg'} icon={Check} loading={act.isPending && act.variables?.action === 'done'} onClick={() => run('done')}>
            {t('day.doneBtn')}
          </Button>
          {hero ? (
            <div className="grid grid-cols-2 gap-2">
              <Button size="lg" variant="surface" disabled={occ.snoozes >= 3} onClick={() => run('snooze')}>
                {t('day.later')}
              </Button>
              <Button size="lg" variant="surface" onClick={() => run('help')}>
                {t('day.help')}
              </Button>
            </div>
          ) : (
            <>
              <Button size="lg" variant="surface" disabled={occ.snoozes >= 3} onClick={() => run('snooze')}>
                {t('day.later')}
              </Button>
              <Button size="lg" variant="surface" onClick={() => run('help')}>
                {t('day.help')}
              </Button>
            </>
          )}
        </div>
      )}
      {occ.confirmedByName && occ.status === 'caregiver_confirmed' && <div className="text-sm text-muted mt-2">{t('day.confirmedBy', { name: occ.confirmedByName })}</div>}
    </div>
  )
}

export function TalkButton({ big }: { big?: boolean }) {
  const { t } = useT()
  const { user } = useAuth()
  const nav = useNavigate()
  const name = useHelperName(user?.prefs)
  return (
    <motion.button
      whileTap={{ scale: 0.97 }}
      onClick={() => nav('/p/assistant?listen=1')}
      className={cx('w-full rounded-[28px] bg-primary text-primary-ink shadow-lift flex items-center gap-4 px-5 text-left relative overflow-hidden', big ? 'min-h-28' : 'min-h-24')}
    >
      <motion.div className="absolute -right-8 -top-8 w-40 h-40 rounded-full bg-white/10" animate={{ scale: [1, 1.15, 1] }} transition={{ duration: 3, repeat: Infinity }} />
      <div className={cx('rounded-full bg-white/20 grid place-items-center shrink-0', big ? 'w-20 h-20' : 'w-16 h-16')}>
        <Mic size={big ? 40 : 32} strokeWidth={2.4} />
      </div>
      <div className="relative">
        <div className={cx('font-extrabold leading-tight', big ? 'text-[1.6rem]' : 'text-[1.35rem]')}>{t('home.talk', { name })}</div>
        <div className="opacity-85 font-semibold">{t('home.talkHint')}</div>
      </div>
    </motion.button>
  )
}

export function ContactButton({ big }: { big?: boolean }) {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button size={big ? 'xl' : 'lg'} variant="surface" icon={HeartHandshake} full onClick={() => setOpen(true)}>
        {t('home.contact')}
      </Button>
      <ContactSheet open={open} onClose={() => setOpen(false)} />
    </>
  )
}

export function ContactSheet({ open, onClose, memberIds, reason }: { open: boolean; onClose: () => void; memberIds?: string[]; reason?: string }) {
  const { t } = useT()
  const fam = useFamily()
  const { user } = useAuth()
  const [sent, setSent] = useState<{ id: string; status: string; devices: number; live: number; caregivers: number } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState(false)
  const help = useQuery({ queryKey: ['help'], queryFn: () => api('/help'), enabled: !!sent, refetchInterval: sent ? 4000 : false })
  const live = sent && help.data?.requests?.find((r: any) => r.id === sent.id)
  const status = live?.status || sent?.status
  const members: Member[] = (fam.data?.members || []).filter((m) => m.phone && (!memberIds?.length || memberIds.includes(m.id)))
  const trusted = user?.profile?.trustedContactPhone
  async function send(kind: string, message?: string) {
    setBusy(kind)
    try {
      setSent(await api('/help', { body: { kind, message } }))
    } catch {
      setSent({ id: '', status: 'failed', devices: 0, live: 0, caregivers: 0 })
    } finally {
      setBusy(null)
      setMsg(false)
    }
  }
  useEffect(() => {
    if (!open) setSent(null)
  }, [open])
  return (
    <Sheet open={open} onClose={onClose} title={t('contact.title')}>
      <div className="flex flex-col gap-3">
        {reason === 'help' && (
          <a href="tel:112" className="flex items-center gap-3 rounded-[22px] bg-rose text-white p-4 font-extrabold text-xl">
            <Siren size={28} /> {t('contact.emergency')}
          </a>
        )}
        {members.slice(0, 4).map((m) => (
          <a key={m.id} href={`tel:${m.phone}`} className="card p-3 flex items-center gap-3 active:scale-[0.99] transition">
            <Avatar src={m.photo} name={m.name} size={60} />
            <div className="flex-1">
              <div className="text-lg font-extrabold">{t('contact.call', { name: m.name })}</div>
              <div className="text-muted">{t(`rel.${m.relation}`)}</div>
            </div>
            <div className="w-12 h-12 rounded-full bg-primary text-primary-ink grid place-items-center">
              <Phone />
            </div>
          </a>
        ))}
        {!members.length && trusted && (
          <a href={`tel:${trusted}`} className="card p-4 flex items-center gap-3 font-extrabold text-lg">
            <Phone /> {t('contact.call', { name: user?.profile?.trustedContactName || trusted })}
          </a>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Button size="lg" variant="soft" icon={PhoneCall} loading={busy === 'callback'} onClick={() => send('callback')}>
            {t('contact.callback')}
          </Button>
          <Button size="lg" variant="soft" icon={MessageSquareText} onClick={() => setMsg((v) => !v)}>
            {t('contact.message')}
          </Button>
        </div>
        <AnimatePresence>
          {msg && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="flex flex-col gap-2 overflow-hidden">
              {['quick1', 'quick2', 'quick3'].map((q) => (
                <Button key={q} variant="outline" size="lg" onClick={() => send('message', t(`contact.${q}`))} loading={busy === 'message'}>
                  {t(`contact.${q}`)}
                </Button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
        <button onClick={() => send('help')} disabled={!!busy} className="rounded-[24px] bg-rose-soft text-[#b23a45] p-4 flex items-center gap-3 text-left font-extrabold">
          <LifeBuoy size={34} />
          <div>
            <div className="text-xl">{t('contact.help')}</div>
            <div className="text-sm font-semibold opacity-80">{t('contact.helpDesc')}</div>
          </div>
        </button>
        {sent && (
          <div className={cx('rounded-2xl p-3 font-bold flex items-center gap-2', status === 'failed' ? 'bg-rose-soft text-[#b23a45]' : 'bg-mint-soft text-[#2f8a62]')} role="status">
            {status === 'failed'
              ? t('contact.sendFailed')
              : sent.caregivers === 0
                ? t('contact.statusNone')
                : status === 'seen' || status === 'resolved'
                  ? t('contact.statusSeen', { name: live?.seen_by_name || '' })
                  : status === 'delivered'
                    ? t('contact.statusDelivered', { n: sent.devices + sent.live })
                    : t('contact.statusSent')}
          </div>
        )}
      </div>
    </Sheet>
  )
}

export function PageHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: React.ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-3 pt-6 pb-4">
      <div>
        <h1 className="font-display font-semibold text-[1.9rem] leading-tight">{title}</h1>
        {subtitle && <p className="text-muted mt-1">{subtitle}</p>}
      </div>
      {right}
    </div>
  )
}
