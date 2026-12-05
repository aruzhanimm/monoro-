import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { Plus, CalendarPlus, Mail, UserPlus, BellRing, Phone, CheckCheck, Clock, Sparkles, AlertTriangle, Zap, RotateCcw, Timer, ChevronRight, Bot } from 'lucide-react'
import { useT } from '../../i18n'
import { useAuth } from '../../lib/auth'
import { api, session } from '../../lib/api'
import { useToday, useOccAction } from '../../lib/hooks'
import { fmtTime, fmtShort, relTime, whoPhrase, fmtFullDate } from '../../lib/format'
import { Button, Card, CATEGORY, IconBubble, StatusPill, Skeleton, ErrorState, Sheet, Field, Badge, useToast, cx } from '../../components/ui'
import { Avatar } from '../../components/People'
import { Progress } from '../person/Home'
import { usePerson } from './CaregiverApp'
import { TaskForm, EventForm } from './Calendar'
import { MemberForm } from './FamilyAdmin'
import type { Occurrence } from '../../lib/types'

export function H2({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 mb-3">
      <h2 className="text-lg font-extrabold">{children}</h2>
      {right}
    </div>
  )
}

export function Overview() {
  const { t, lang } = useT()
  const { user } = useAuth()
  const nav = useNavigate()
  const person = usePerson()
  const today = useToday()
  const [sheet, setSheet] = useState<null | 'task' | 'event' | 'note' | 'member'>(null)
  const p = person.data?.person
  const d = today.data
  const attention = d?.occurrences.filter((o) => ['missed', 'needs_help'].includes(o.status)) || []
  const pendingNow = d?.occurrences.filter((o) => ['pending', 'snoozed'].includes(o.status)) || []
  const activity = useQuery({ queryKey: ['activity', 'recent'], queryFn: () => api('/activity?limit=8') })

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-muted font-bold">{fmtFullDate(Date.now(), lang)}</div>
          <h1 className="font-display text-[1.9rem] font-semibold leading-tight">{t('cg.hello', { name: user!.name })}</h1>
        </div>
      </div>

      {/* hero */}
      <div className="grid lg:grid-cols-[1.3fr_1fr] gap-4">
        <Card className="p-5 relative overflow-hidden">
          <div className="absolute -right-16 -top-16 w-64 h-64 rounded-full bg-primary-soft" />
          <div className="relative flex items-center gap-4">
            {p ? <Avatar src={p.photo} name={p.name} size={76} ring /> : <Skeleton className="w-20 h-20 !rounded-full" />}
            <div className="flex-1 min-w-0">
              <div className="text-sm font-extrabold text-muted uppercase">{t('common.today')}</div>
              <div className="text-2xl font-extrabold truncate">{p?.name}</div>
              {p && <Badge tone="mint">{t(`modes.${p.prefs.mode}`)}</Badge>}
            </div>
            {d && <Progress done={d.counts.done} total={d.counts.total} size={84} />}
          </div>
          {d && (
            <div className="relative grid grid-cols-4 gap-2 mt-5">
              <Stat n={d.counts.done} label={t('cg.confirmed')} tone="mint" />
              <Stat n={d.counts.open} label={t('cg.open')} tone="sky" />
              <Stat n={d.occurrences.filter((o) => o.status === 'missed').length} label={t('cg.notConfirmed')} tone="peach" />
              <Stat n={d.occurrences.filter((o) => o.status === 'needs_help').length} label={t('cg.needsHelp')} tone="rose" />
            </div>
          )}
        </Card>
        <Card className="p-5">
          <H2>{t('cg.quick')}</H2>
          <div className="grid grid-cols-2 gap-2">
            <QuickBtn icon={Plus} label={t('cg.addTask')} tone="mint" onClick={() => setSheet('task')} />
            <QuickBtn icon={CalendarPlus} label={t('cg.addVisit')} tone="sun" onClick={() => setSheet('event')} />
            <QuickBtn icon={Mail} label={t('cg.sendNote')} tone="lavender" onClick={() => setSheet('note')} />
            <QuickBtn icon={UserPlus} label={t('cg.addPhoto')} tone="peach" onClick={() => setSheet('member')} />
          </div>
          {p?.phone && (
            <a href={`tel:${p.phone}`} className="mt-2 h-12 rounded-2xl bg-primary text-primary-ink font-extrabold flex items-center justify-center gap-2">
              <Phone size={18} /> {t('cg.call')} {p.name.split(' ')[0]}
            </a>
          )}
        </Card>
      </div>

      {user!.isDemo && <DemoTools open={pendingNow.concat(d?.occurrences.filter((o) => o.status === 'scheduled') || [])} />}

      {/* attention */}
      <section>
        <H2>{t('cg.attention')}</H2>
        {today.isLoading && <Skeleton className="h-24" />}
        {today.isError && <ErrorState error={today.error} onRetry={() => today.refetch()} />}
        {d && !attention.length && !pendingNow.length && (
          <Card className="p-4 flex items-center gap-3">
            <IconBubble icon={CheckCheck} tone="mint" />
            <div className="font-bold">{t('cg.nothingAttention')}</div>
          </Card>
        )}
        <div className="grid md:grid-cols-2 gap-3">
          {[...attention, ...pendingNow].map((o) => (
            <AttentionCard key={o.id} o={o} phone={p?.phone || null} />
          ))}
        </div>
      </section>

      <div className="grid lg:grid-cols-[1.3fr_1fr] gap-6">
        {/* timeline */}
        <section>
          <H2 right={<Button size="sm" variant="ghost" onClick={() => nav('/c/calendar')}>{t('cg.calendar')} <ChevronRight size={16} /></Button>}>{t('common.today')}</H2>
          <Card className="p-2">
            {d?.events.map((e) => (
              <div key={e.id} className="flex items-center gap-3 p-3 rounded-2xl">
                <div className="w-14 text-right font-black tabular-nums">{fmtTime(e.startsAt, lang)}</div>
                {e.host ? <Avatar src={e.host.photo} name={e.host.name} size={40} /> : <IconBubble icon={CalendarPlus} tone="sun" size={40} />}
                <div className="flex-1 min-w-0">
                  <div className="font-bold truncate">{e.title}</div>
                  <div className="text-xs text-muted">{e.location}</div>
                </div>
                <StatusPill status={e.status} />
              </div>
            ))}
            {d?.occurrences.map((o) => {
              const meta = CATEGORY[o.task.category] || CATEGORY.personal
              return (
                <div key={o.id} className="flex items-center gap-3 p-3 rounded-2xl hover:bg-surface-2">
                  <div className="w-14 text-right font-black tabular-nums text-ink-2">{fmtTime(o.scheduledAt, lang)}</div>
                  <IconBubble icon={meta.icon} tone={meta.tone} size={40} />
                  <div className="flex-1 min-w-0">
                    <div className="font-bold truncate">{o.task.title}</div>
                    <div className="text-xs text-muted truncate">
                      {o.confirmedByName && o.confirmedAt ? `${o.confirmedByName} · ${fmtTime(o.confirmedAt, lang)}` : o.attempts ? t('cg.attempts', { n: o.attempts }) : t(`cat.${o.task.category}`)}
                    </div>
                  </div>
                  <StatusPill status={o.status} />
                </div>
              )
            })}
            {d && !d.occurrences.length && !d.events.length && <div className="p-6 text-center text-muted">{t('day.empty')}</div>}
          </Card>
        </section>

        <div className="flex flex-col gap-6">
          <AiSummary />
          <section>
            <H2>{t('cg.upcoming')}</H2>
            <div className="flex flex-col gap-2">
              {d?.upcoming.slice(0, 4).map((e) => (
                <Card key={e.id} className="p-3 flex items-center gap-3">
                  {e.host ? <Avatar src={e.host.photo} name={e.host.name} size={44} /> : <IconBubble icon={CalendarPlus} tone="sun" size={44} />}
                  <div className="flex-1 min-w-0">
                    <div className="font-bold truncate">{e.title}</div>
                    <div className="text-sm text-muted">{fmtShort(e.startsAt, lang)}</div>
                  </div>
                  <StatusPill status={e.status} />
                </Card>
              ))}
            </div>
          </section>
          <section>
            <H2 right={<Button size="sm" variant="ghost" onClick={() => nav('/c/activity')}>{t('common.seeAll')}</Button>}>{t('cg.lastEvents')}</H2>
            <Card className="p-2">
              {activity.data?.activity.map((a: any) => (
                <div key={a.id} className="flex items-center gap-3 px-3 py-2.5">
                  <div className="w-2 h-2 rounded-full bg-primary shrink-0" />
                  <div className="flex-1 min-w-0 text-[0.95rem]">
                    <span className="font-bold">{t(`activity.types.${a.type}`)}</span>
                    {a.data?.title && <span className="text-ink-2"> · {a.data.title}</span>}
                    {a.data?.simulated && <Badge tone="sun" className="ml-1">{t('common.simulated')}</Badge>}
                  </div>
                  <div className="text-xs text-muted whitespace-nowrap">{relTime(a.createdAt, lang)}</div>
                </div>
              ))}
            </Card>
          </section>
        </div>
      </div>

      <TaskForm open={sheet === 'task'} onClose={() => setSheet(null)} />
      <EventForm open={sheet === 'event'} onClose={() => setSheet(null)} />
      <NoteForm open={sheet === 'note'} onClose={() => setSheet(null)} />
      <MemberForm open={sheet === 'member'} onClose={() => setSheet(null)} />
    </div>
  )
}

function Stat({ n, label, tone }: { n: number; label: string; tone: string }) {
  return (
    <div className="rounded-2xl p-3 text-center" style={{ background: `var(--${tone}-soft)` }}>
      <div className="text-2xl font-black">{n}</div>
      <div className="text-[0.72rem] font-bold text-ink-2 leading-tight">{label}</div>
    </div>
  )
}
function QuickBtn({ icon, label, tone, onClick }: { icon: any; label: string; tone: any; onClick: () => void }) {
  return (
    <motion.button whileTap={{ scale: 0.97 }} onClick={onClick} className="rounded-2xl p-3 flex flex-col items-start gap-2 hairline bg-surface-2 hover:bg-bg-2 text-left font-extrabold text-[0.92rem] leading-tight">
      <IconBubble icon={icon} tone={tone} size={38} />
      {label}
    </motion.button>
  )
}

function AttentionCard({ o, phone }: { o: Occurrence; phone: string | null }) {
  const { t, lang } = useT()
  const act = useOccAction()
  const toast = useToast()
  const [resched, setResched] = useState(false)
  const [time, setTime] = useState('')
  const meta = CATEGORY[o.task.category] || CATEGORY.personal
  const run = (action: string, extra?: any) =>
    act.mutate({ id: o.id, action, ...extra }, { onSuccess: () => toast({ title: t('common.saved'), tone: 'mint' }), onError: (e: any) => toast({ title: t(`errors.${e.code}`), tone: 'rose' }) })
  return (
    <Card className={cx('p-4', o.status === 'needs_help' && '!border-rose')}>
      <div className="flex items-start gap-3">
        <IconBubble icon={meta.icon} tone={meta.tone} />
        <div className="flex-1 min-w-0">
          <div className="font-extrabold text-lg leading-tight">{o.task.title}</div>
          <div className="text-sm text-muted flex items-center gap-1.5 mt-0.5">
            <Clock size={14} /> {fmtTime(o.scheduledAt, lang)} · {t('cg.attempts', { n: o.attempts })}
            {o.escalatedAt && <Badge tone="peach">{t('cg.escalated')}</Badge>}
          </div>
        </div>
        <StatusPill status={o.status} />
      </div>
      {o.status === 'missed' && <p className="text-xs text-muted mt-2">{t('cg.obsNote')}</p>}
      <div className="flex flex-wrap gap-2 mt-3">
        <Button size="sm" icon={BellRing} loading={act.isPending && act.variables?.action === 'remind'} onClick={() => run('remind')}>{t('cg.remindAgain')}</Button>
        {phone && <a href={`tel:${phone}`} className="h-10 px-4 rounded-xl bg-primary-soft text-primary font-extrabold inline-flex items-center gap-1.5"><Phone size={16} /> {t('cg.call')}</a>}
        <Button size="sm" variant="outline" icon={CheckCheck} onClick={() => run('caregiver_confirm')}>{t('cg.confirmChecked')}</Button>
        <Button size="sm" variant="ghost" icon={Timer} onClick={() => setResched((v) => !v)}>{t('cg.reschedule')}</Button>
      </div>
      {resched && (
        <div className="flex gap-2 mt-3">
          <input type="time" className="field !min-h-11" value={time} onChange={(e) => setTime(e.target.value)} />
          <Button size="sm" disabled={!time} onClick={() => { run('reschedule', { time }); setResched(false) }}>{t('common.save')}</Button>
        </div>
      )}
    </Card>
  )
}

function AiSummary() {
  const { t, lang } = useT()
  const [range, setRange] = useState<'day' | 'week'>('day')
  const facts = useQuery({ queryKey: ['insights', 'summary', range, lang], queryFn: () => api(`/assistant/insights/summary?range=${range}&lang=${lang}`) })
  const gen = useMutation({ mutationFn: () => api('/assistant/insights/ai-summary', { body: { range, lang } }) })
  const f = facts.data?.facts
  return (
    <Card className="p-5 bg-gradient-to-br from-lavender-soft/70 to-surface">
      <H2
        right={
          <div className="flex p-1 rounded-xl bg-surface hairline">
            {(['day', 'week'] as const).map((r) => (
              <button key={r} onClick={() => { setRange(r); gen.reset() }} className={cx('px-3 h-8 rounded-lg text-sm font-bold', range === r ? 'bg-primary text-primary-ink' : 'text-muted')}>
                {r === 'day' ? t('cg.daily') : t('cg.weekly')}
              </button>
            ))}
          </div>
        }
      >
        <span className="inline-flex items-center gap-2"><Sparkles size={18} className="text-lavender" /> {t('cg.aiSummary')}</span>
      </H2>
      <div className="text-xs font-extrabold text-muted uppercase mb-1">{t('cg.facts')}</div>
      {f ? (
        <div className="grid grid-cols-3 gap-2 text-center">
          <MiniFact n={`${f.confirmedByUser + f.confirmedByFamily}/${f.total}`} l={t('cg.confirmed')} />
          <MiniFact n={f.notConfirmed} l={t('cg.notConfirmed')} />
          <MiniFact n={f.snoozes} l={t('cg.snoozes')} />
          <MiniFact n={f.remindersSent} l={t('cg.remindersSent')} />
          <MiniFact n={f.helpRequests} l={t('cg.helpRequests')} />
          <MiniFact n={f.needsHelp} l={t('cg.needsHelp')} />
        </div>
      ) : (
        <Skeleton className="h-24" />
      )}
      {(facts.data?.observations?.length || 0) > 0 && (
        <>
          <div className="text-xs font-extrabold text-muted uppercase mt-4 mb-1">{t('cg.observations')}</div>
          <ul className="flex flex-col gap-1">
            {facts.data.observations.map((o: any, i: number) => (
              <li key={i} className="flex gap-2 text-[0.95rem]">
                <AlertTriangle size={16} className="text-[#986c07] mt-1 shrink-0" />
                {t(`cg.obs_${o.key}`, { ...o.values, category: o.values.category ? t(`cat.${o.values.category}`) : '' })}
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted mt-1">{t('cg.obsNote')}</p>
        </>
      )}
      <div className="mt-4">
        {gen.data ? (
          <div className="rounded-2xl bg-surface hairline p-4">
            <div className="flex items-center gap-2 text-xs font-extrabold text-lavender uppercase mb-1"><Bot size={14} /> {gen.data.engine === 'openai' ? 'AI' : 'Template'}</div>
            <p className="font-semibold leading-relaxed">{gen.data.text}</p>
            <p className="text-xs text-muted mt-2">{t('cg.aiSummaryNote')}</p>
          </div>
        ) : (
          <Button variant="soft" full icon={Sparkles} loading={gen.isPending} onClick={() => gen.mutate()}>
            {t('cg.generate')}
          </Button>
        )}
      </div>
    </Card>
  )
}
function MiniFact({ n, l }: { n: any; l: string }) {
  return (
    <div className="rounded-xl bg-surface/80 p-2">
      <div className="text-xl font-black">{n}</div>
      <div className="text-[0.68rem] font-bold text-muted leading-tight">{l}</div>
    </div>
  )
}

function NoteForm({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useT()
  const toast = useToast()
  const [text, setText] = useState('')
  const m = useMutation({
    mutationFn: () => api('/notes', { body: { text } }),
    onSuccess: () => {
      toast({ title: t('notes.sent'), tone: 'mint' })
      setText('')
      onClose()
    },
  })
  return (
    <Sheet open={open} onClose={onClose} title={t('notes.title')}>
      <Field label={t('notes.title')} hint={t('notes.hint')}>
        <textarea className="field min-h-28" value={text} onChange={(e) => setText(e.target.value)} placeholder={t('notes.placeholder')} maxLength={280} />
      </Field>
      <Button full size="lg" className="mt-4" icon={Mail} loading={m.isPending} disabled={!text.trim()} onClick={() => m.mutate()}>
        {t('common.send')}
      </Button>
    </Sheet>
  )
}

function DemoTools({ open }: { open: Occurrence[] }) {
  const { t, lang } = useT()
  const toast = useToast()
  const qc = useQueryClient()
  const [busy, setBusy] = useState<string | null>(null)
  const run = async (k: string, fn: () => Promise<any>, msg?: string) => {
    setBusy(k)
    try {
      await fn()
      if (msg) toast({ title: msg, tone: 'mint' })
      qc.invalidateQueries()
    } catch (e: any) {
      toast({ title: t(`errors.${e.code}`) || e.code, tone: 'rose' })
    } finally {
      setBusy(null)
    }
  }
  return (
    <Card className="p-4 border-dashed !border-[#e0b24a] bg-sun-soft/40">
      <div className="flex items-center gap-2 font-extrabold mb-1">
        <Zap size={18} className="text-[#986c07]" /> {t('cg.demoTools')} <Badge tone="sun">{t('common.demo')}</Badge>
      </div>
      <p className="text-sm text-ink-2 mb-3">{t('cg.demoFast')}</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" icon={Timer} loading={busy === 'quick'} onClick={() => run('quick', () => api('/demo/quick-task', { body: { title: lang === 'en' ? 'Drink a glass of water' : lang === 'kk' ? 'Бір стақан су ішу' : 'Выпить стакан воды', category: 'water', inSeconds: 20 } }), t('task.inSeconds'))}>
          {t('cg.demoQuick')}
        </Button>
        {open.slice(0, 3).map((o) => (
          <Button key={o.id} size="sm" variant="outline" icon={BellRing} loading={busy === o.id} onClick={() => run(o.id, () => api(`/demo/fire/${o.id}`, { body: {} }))}>
            {t('cg.demoFire')}: {o.task.title}
          </Button>
        ))}
        <Button size="sm" variant="ghost" icon={RotateCcw} loading={busy === 'reset'} onClick={() => run('reset', () => api('/demo/start', { body: { role: 'caregiver', reset: true, lang, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } }).then((r: any) => { session.token = r.token; session.personId = null; location.reload() }))}>
          {t('cg.demoReset')}
        </Button>
      </div>
    </Card>
  )
}
export { whoPhrase }
