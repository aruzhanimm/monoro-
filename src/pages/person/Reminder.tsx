import { motion, AnimatePresence } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Check, Clock, LifeBuoy, Volume2, X, ListChecks, Pill, Info } from 'lucide-react'
import { useT } from '../../i18n'
import { useAuth } from '../../lib/auth'
import { api } from '../../lib/api'
import { fmtTime } from '../../lib/format'
import { useOccAction } from '../../lib/hooks'
import { Helper, CATEGORY, IconBubble, cx, Badge, DemoBadge } from '../../components/ui'
import { Photo } from '../../components/People'
import { useSpeaker, ContactSheet } from './parts'
import type { Occurrence } from '../../lib/types'
import type { MascotState } from '../../components/Mascot'

/** Full-screen reminder: the companion greets, speaks the task and offers three huge, simple buttons. */
export function ReminderTakeover({ occurrenceId, onClose }: { occurrenceId: string; onClose: () => void }) {
  const { t, lang } = useT()
  const { user } = useAuth()
  const nav = useNavigate()
  const q = useQuery<{ occurrence: Occurrence }>({ queryKey: ['occurrence', occurrenceId], queryFn: () => api(`/occurrences/${occurrenceId}`) })
  const act = useOccAction()
  const { speaking, say, stop } = useSpeaker()
  const [result, setResult] = useState<'done' | 'snooze' | 'help' | 'error' | null>(null)
  const [errCode, setErrCode] = useState<string | null>(null)
  const [blocked, setBlocked] = useState(false)
  const [contact, setContact] = useState(false)
  const spoke = useRef(false)
  const occ = q.data?.occurrence
  const name = user?.profile?.preferredAddress || user?.name || ''
  const isMed = occ?.task.category === 'medication'
  const already = occ && ['done', 'caregiver_confirmed'].includes(occ.status)
  const meta = CATEGORY[occ?.task.category || 'personal'] || CATEGORY.personal

  const line = occ ? `${t('reminder.greeting', { name })} ${t('reminder.timeFor')} ${occ.task.title}.${occ.task.description ? ' ' + occ.task.description + '.' : ''}${isMed ? ' ' + t('reminder.medNote') : ''}` : ''

  useEffect(() => {
    if (!occ || spoke.current || already) return
    const id = setTimeout(async () => {
      spoke.current = true
      try { navigator.vibrate?.([200, 100, 200]) } catch {}
      playChime()
      if (occ.task.voiceReminder === false) return
      const r = await say(line)
      if (r === 'blocked') setBlocked(true)
    }, 700)
    return () => clearTimeout(id)
  }, [occ?.id])

  async function run(action: 'done' | 'snooze' | 'help') {
    stop()
    try {
      await act.mutateAsync({ id: occurrenceId, action })
      setResult(action)
      const msg = action === 'done' ? `${t('reminder.thanks')} ${t('reminder.thanksBody')}` : action === 'snooze' ? t('reminder.snoozed') : t('reminder.helpSent')
      say(msg)
      if (action === 'help') setContact(true)
      if (action !== 'help') setTimeout(close, 3800)
    } catch (e: any) {
      setErrCode(e.code)
      setResult('error')
    }
  }
  function close() {
    stop()
    onClose()
  }

  const state: MascotState = result === 'done' ? 'celebrating' : result === 'help' ? 'supporting' : speaking ? 'speaking' : already ? 'idle' : 'reminding'

  return (
    <motion.div className="fixed inset-0 z-[60] bg-bg flex flex-col overflow-y-auto" initial={{ opacity: 0, scale: 1.02 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} role="dialog" aria-modal="true" aria-label={t('reminder.timeFor')}>
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <motion.div className="absolute -top-32 left-1/2 -translate-x-1/2 w-[140vw] max-w-[900px] aspect-square rounded-full" style={{ background: 'radial-gradient(circle, var(--primary-soft) 0%, transparent 65%)' }} animate={{ scale: [1, 1.06, 1] }} transition={{ duration: 4, repeat: Infinity }} />
      </div>
      <div className="relative max-w-xl w-full mx-auto px-5 pt-safe flex flex-col flex-1">
        <div className="flex items-center justify-between pt-4">
          <div className="flex items-center gap-2 font-extrabold text-ink-2">
            <Clock size={20} /> {occ ? fmtTime(occ.scheduledAt, lang) : '—'}
            {user?.isDemo && <DemoBadge />}
          </div>
          <button onClick={close} className="w-12 h-12 rounded-2xl bg-surface hairline grid place-items-center" aria-label={t('common.close')}>
            <X />
          </button>
        </div>

        <div className="flex flex-col items-center text-center mt-2">
          <motion.div initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 140, damping: 15 }}>
            <Helper prefs={user?.prefs} state={state} size={230} />
          </motion.div>
          <AnimatePresence mode="wait">
            {result === 'done' || result === 'snooze' || result === 'help' ? (
              <motion.div key="r" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mt-3">
                <div className="font-display text-[2rem] font-semibold leading-tight">{result === 'done' ? t('reminder.thanks') : result === 'snooze' ? t('reminder.snoozed') : t('reminder.helpSent')}</div>
                {result === 'done' && <p className="text-xl text-ink-2 mt-2">{t('reminder.thanksBody')}</p>}
              </motion.div>
            ) : (
              <motion.div key="q" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mt-2 w-full">
                <div className="text-2xl font-extrabold text-ink-2">{t('reminder.greeting', { name })}</div>
                <div className="text-lg font-bold text-muted mt-1">{t('reminder.timeFor')}</div>
                <div className="card mt-3 p-5 flex items-center gap-4 text-left">
                  <IconBubble icon={meta.icon} tone={meta.tone} size={76} />
                  <div className="flex-1 min-w-0">
                    {occ?.task.priority === 'high' && <Badge tone="lavender">{t('reminder.priority')}</Badge>}
                    <div className="font-display text-[1.85rem] leading-tight font-semibold mt-0.5">{occ?.task.title || '…'}</div>
                    {occ?.task.description && <div className="text-lg text-ink-2 mt-1">{occ.task.description}</div>}
                  </div>
                </div>
                {occ?.task.photo && <Photo src={occ.task.photo} alt={occ.task.title} className="mt-3 aspect-[16/10] w-full rounded-2xl" />}
                {isMed && (
                  <div className="mt-3 rounded-[22px] bg-lavender-soft p-4 flex gap-3 text-left text-[1.05rem] font-bold text-[#3d3270]">
                    <Pill className="shrink-0 mt-0.5" /> {t('reminder.medNote')}
                  </div>
                )}
                {occ?.task.createdByName && <div className="text-sm text-muted mt-2">{t('reminder.fromFamily', { name: occ.task.createdByName })}</div>}
                {already && (
                  <div className="mt-3 rounded-2xl bg-mint-soft p-3 font-extrabold text-[#2f8a62] flex items-center justify-center gap-2">
                    <Check /> {t('reminder.alreadyDone')}
                  </div>
                )}
                {result === 'error' && <div className="mt-3 rounded-2xl bg-rose-soft p-3 font-bold text-[#b23a45]">{t(`errors.${errCode}`)}</div>}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="mt-auto pt-6 pb-safe flex flex-col gap-3">
          {!result && !already && (
            <>
              <motion.button whileTap={{ scale: 0.97 }} disabled={act.isPending} onClick={() => run('done')} className="min-h-24 rounded-[30px] bg-primary text-primary-ink shadow-lift flex items-center justify-center gap-3 text-[1.7rem] font-extrabold">
                <Check size={38} strokeWidth={3} /> {t('reminder.done')}
              </motion.button>
              <div className="grid grid-cols-2 gap-3">
                <motion.button whileTap={{ scale: 0.97 }} disabled={act.isPending || (occ?.snoozes || 0) >= 3} onClick={() => run('snooze')} className="min-h-20 rounded-[26px] bg-surface hairline shadow-soft flex flex-col items-center justify-center gap-1 text-lg font-extrabold disabled:opacity-50">
                  <Clock size={28} /> {t('reminder.later')}
                </motion.button>
                <motion.button whileTap={{ scale: 0.97 }} disabled={act.isPending} onClick={() => run('help')} className="min-h-20 rounded-[26px] bg-rose-soft text-[#b23a45] flex flex-col items-center justify-center gap-1 text-lg font-extrabold">
                  <LifeBuoy size={28} /> {t('reminder.help')}
                </motion.button>
              </div>
            </>
          )}
          <div className="flex gap-3">
            <button onClick={() => (speaking ? stop() : say(line, { force: true }).then((r) => setBlocked(r === 'blocked')))} className={cx('flex-1 min-h-14 rounded-2xl font-extrabold flex items-center justify-center gap-2', blocked ? 'bg-sun-soft text-[#986c07] animate-pulse' : 'bg-bg-2 text-ink-2')}>
              <Volume2 /> {t('reminder.listenAgain')}
            </button>
            {occ?.task.routineId && (
              <button onClick={() => { close(); nav(`/p/routine/${occ.task.routineId}`) }} className="flex-1 min-h-14 rounded-2xl bg-sky-soft text-[#23679c] font-extrabold flex items-center justify-center gap-2">
                <ListChecks /> {t('reminder.steps')}
              </button>
            )}
          </div>
          {(result || already) && (
            <button onClick={close} className="min-h-14 rounded-2xl bg-surface hairline font-extrabold text-lg">
              {t('reminder.closed')}
            </button>
          )}
          <div className="h-2" />
        </div>
      </div>
      <ContactSheet open={contact} onClose={() => setContact(false)} />
    </motion.div>
  )
}

export function ReminderPage() {
  const { id } = useParams()
  const nav = useNavigate()
  return <ReminderTakeover occurrenceId={id!} onClose={() => nav('/p/home', { replace: true })} />
}

/** Soft, recognisable two-note chime (WebAudio — no file needed, never harsh). */
export function playChime() {
  try {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext
    const ctx = new Ctx()
    const notes = [659.25, 880, 1046.5]
    notes.forEach((f, i) => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = 'sine'
      o.frequency.value = f
      const t0 = ctx.currentTime + i * 0.18
      g.gain.setValueAtTime(0, t0)
      g.gain.linearRampToValueAtTime(0.18, t0 + 0.02)
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.9)
      o.connect(g).connect(ctx.destination)
      o.start(t0)
      o.stop(t0 + 1)
    })
    setTimeout(() => ctx.close(), 1800)
  } catch {}
}
export { Info }
