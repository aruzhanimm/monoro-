import { DemoReminder } from '../../components/DemoReminder'
import { FamilyNoteForm } from '../../components/FamilyNoteForm'
import { useState } from 'react'
import { motion } from 'framer-motion'
import { useNavigate } from 'react-router-dom'
import { Settings2, ListChecks, Footprints, Sun, Moon, ChevronRight, Volume2, Mail } from 'lucide-react'
import { useT } from '../../i18n'
import { useAuth } from '../../lib/auth'
import { useToday, useFamily, useNotes, useRoutines } from '../../lib/hooks'
import { fmtTime, fmtWeekday, partOfDay, whoPhrase } from '../../lib/format'
import { Button, Card, Skeleton, ErrorState, IconBubble, cx } from '../../components/ui'
import { Avatar } from '../../components/People'
import { DayClock, HelperBubble, VisitCard, TaskCard, TalkButton, ContactButton, ListenButton } from './parts'
import type { Occurrence, Today } from '../../lib/types'
import { GamesEntry } from './Games'

function pickNext(d?: Today): Occurrence | undefined {
  if (!d) return
  const open = d.occurrences.filter((o) => ['pending', 'snoozed', 'needs_help'].includes(o.status))
  if (open.length) return open[0]
  return d.occurrences.find((o) => o.status === 'scheduled' && o.scheduledAt > Date.now() - 60_000)
}

export function useGreeting(d?: Today) {
  const { t, lang } = useT()
  const { user } = useAuth()
  const address = user?.profile?.preferredAddress || user?.name || ''
  const now = Date.now()
  const pod = partOfDay(now)
  const parts = [t('home.greetLine', { greet: t(`partOfDay.${pod}`), name: address }), `${t('home.today')} ${lang === 'en' ? fmtWeekday(now, lang) : fmtWeekday(now, lang).toLowerCase()}.`]
  const visit = d?.events.find((e) => e.host && e.startsAt > now - 30 * 60000)
  const next = pickNext(d)
  if (visit?.host) parts.push(t('home.visitToday', { time: fmtTime(visit.startsAt, lang), who: whoPhrase(visit.host, t) }) + '.')
  else if (next) parts.push(`${t('home.next')}: ${next.task.title}, ${fmtTime(next.scheduledAt, lang)}.`)
  else if (d && d.counts.total && d.counts.open === 0) parts.push(t('home.allDone'))
  return { text: parts.join(' '), pod, visit, next }
}

export function Home() {
  const { user } = useAuth()
  const mode = user!.prefs.mode
  if (mode === 'supported') return <SupportedHome />
  if (mode === 'assisted') return <AssistedHome />
  return <IndependentHome />
}

function TopRow() {
  const { user } = useAuth()
  const nav = useNavigate()
  const sections = user!.prefs.sections || []
  return (
    <div className="flex items-center justify-between pt-safe pt-4">
      <div className="flex items-center gap-3">
        <Avatar src={user!.photo} name={user!.name} size={48} />
        <div className="font-extrabold text-lg leading-tight">{user!.profile?.preferredAddress || user!.name}</div>
      </div>
      {!sections.includes('profile') && (
        <button onClick={() => nav('/p/profile')} className="w-12 h-12 rounded-2xl bg-surface hairline grid place-items-center text-ink-2" aria-label="settings">
          <Settings2 />
        </button>
      )}
    </div>
  )
}

function FamilyNote({ big }: { big?: boolean }) {
  const { t } = useT()
  const notes = useNotes()
  const n = notes.data?.notes?.[0]
  const [reply, setReply] = useState(false)
  return (
    <>
    {n && (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="card p-4 bg-lavender-soft/60 relative overflow-hidden">
      <div className="flex items-start gap-3">
        {n.senderPhoto ? <Avatar src={n.senderPhoto} name={n.fromName} size={big ? 64 : 52} ring /> : <IconBubble icon={Mail} tone="lavender" />}
        <div className="flex-1 min-w-0">
          <div className="text-sm font-extrabold text-[#5b49c0] uppercase">{t('home.fromFamily')} · {n.fromName}</div>
          {n.text && <p className={cx('font-bold leading-snug mt-1', big ? 'text-xl' : 'text-[1.1rem]')}>“{n.text}”</p>}
          {n.photo && <img src={n.photo} alt="" className="mt-2 rounded-2xl max-h-56 object-cover w-full" />}
        </div>
      </div>
      {n.audioUrl
        ? <audio controls src={n.audioUrl} preload="metadata" aria-label={t('interaction.voiceMessage')} className="mt-3 w-full" />
        : n.text && <ListenButton text={`${n.fromName}: ${n.text}`} className="mt-3" />}
    </motion.div>)}
    <Button variant="soft" icon={Volume2} onClick={() => setReply(true)}>{t('interaction.recordMessage')}</Button>
    <FamilyNoteForm voiceOnly open={reply} onClose={() => setReply(false)} />
    </>
  )
}

function IndependentHome() {
  const { t } = useT()
  const nav = useNavigate()
  const today = useToday()
  const routines = useRoutines()
  const { user } = useAuth()
  const g = useGreeting(today.data)
  const d = today.data
  const visits = d?.events || []
  const next = pickNext(d)
  return (
    <div className="max-w-xl mx-auto px-4 flex flex-col gap-4 pb-6">
      <TopRow />
      <DayClock />
      {today.isLoading ? <Skeleton className="h-28" /> : <HelperBubble text={g.text} size={124} state={g.pod === 'night' ? 'sleeping' : 'greeting'} autoSay />}
      {today.isError && <ErrorState error={today.error} onRetry={() => today.refetch()} />}
      <FamilyNote />
      {user!.isDemo && <DemoReminder />}
      {visits.map((e) => (
        <VisitCard key={e.id} ev={e} />
      ))}
      {today.isLoading ? (
        <Skeleton className="h-40" />
      ) : next ? (
        <div>
          <div className="text-sm font-extrabold text-muted uppercase tracking-wide mb-2 px-1">{t('home.next')}</div>
          <TaskCard occ={next} big />
        </div>
      ) : (
        d && (
          <Card className="p-5 flex items-center gap-3">
            <IconBubble icon={d.counts.total ? Sun : Moon} tone="mint" />
            <div className="font-extrabold text-lg">{d.counts.total ? t('home.allDone') : t('home.noTasks')}</div>
          </Card>
        )
      )}
      {user!.prefs.voiceEnabled && <TalkButton />}
      {d && d.counts.total > 0 && (
        <Card onClick={() => nav('/p/day')} className="p-4 flex items-center gap-4">
          <Progress done={d.counts.done} total={d.counts.total} />
          <div className="flex-1">
            <div className="font-extrabold text-lg">{t('home.progress', { done: d.counts.done, total: d.counts.total })}</div>
            <div className="text-muted">{t('home.seeDay')}</div>
          </div>
          <ChevronRight className="text-muted" />
        </Card>
      )}
      {(routines.data?.routines?.length || 0) > 0 && (
        <div>
          <div className="text-sm font-extrabold text-muted uppercase tracking-wide mb-2 px-1">{t('home.routines')}</div>
          <div className="flex gap-3 overflow-x-auto no-scrollbar -mx-4 px-4 pb-1">
            {routines.data!.routines.map((r) => (
              <Card key={r.id} onClick={() => nav(`/p/routine/${r.id}`)} className="p-4 min-w-[11rem] flex flex-col gap-2">
                <IconBubble icon={r.icon === 'moon' ? Moon : r.icon === 'footprints' ? Footprints : r.icon === 'sun' ? Sun : ListChecks} tone="sky" size={44} />
                <div className="font-extrabold leading-tight">{r.title}</div>
                <div className="text-sm text-muted">{r.steps.length} ✓</div>
              </Card>
            ))}
          </div>
        </div>
      )}
      {!user!.prefs.sections?.includes('games') && <GamesEntry />}
      <ContactButton />
    </div>
  )
}

function AssistedHome() {
  const { t } = useT()
  const today = useToday()
  const { user } = useAuth()
  const g = useGreeting(today.data)
  const d = today.data
  const next = pickNext(d)
  const visit = g.visit
  return (
    <div className="max-w-xl mx-auto px-4 flex flex-col gap-5 pb-6">
      <TopRow />
      <DayClock compact />
      {today.isLoading ? <Skeleton className="h-28" /> : <HelperBubble text={g.text} size={120} state="greeting" autoSay />}
      <FamilyNote big />
      {user!.isDemo && <DemoReminder />}
      <div className="text-base font-extrabold text-muted uppercase tracking-wide -mb-2 px-1">{t('home.oneAction')}</div>
      {today.isLoading ? (
        <Skeleton className="h-56" />
      ) : next ? (
        <TaskCard occ={next} hero />
      ) : visit ? (
        <VisitCard ev={visit} big />
      ) : (
        <Card className="p-6 text-center font-extrabold text-xl">{d?.counts.total ? t('home.allDone') : t('home.noTasks')}</Card>
      )}
      {next && visit && <VisitCard ev={visit} big />}
      {user!.prefs.voiceEnabled && <TalkButton big />}
      {!user!.prefs.sections?.includes('games') && <GamesEntry big />}
      <ContactButton big />
    </div>
  )
}

function SupportedHome() {
  const { t, lang } = useT()
  const nav = useNavigate()
  const today = useToday()
  const fam = useFamily()
  const { user } = useAuth()
  const g = useGreeting(today.data)
  return (
    <div className="max-w-xl mx-auto px-4 flex flex-col gap-5 pb-8">
      <TopRow />
      <div className="text-center">
        <div className="font-display text-[2.4rem] font-semibold leading-none">{fmtWeekday(Date.now(), lang)}</div>
        <div className="text-2xl font-extrabold text-ink-2 mt-1">{fmtTime(Date.now(), lang)}</div>
      </div>
      <HelperBubble text={g.text} size={110} state="greeting" autoSay />
      {g.visit && <VisitCard ev={g.visit} big />}
      <FamilyNote big />
      {user!.isDemo && <DemoReminder />}
      <div className="text-lg font-extrabold px-1">{t('home.yourPeople')}</div>
      <div className="grid grid-cols-2 gap-3">
        {fam.isLoading && [0, 1, 2, 3].map((i) => <Skeleton key={i} className="aspect-[3/4]" />)}
        {fam.data?.members.slice(0, 6).map((m) => (
          <motion.button key={m.id} whileTap={{ scale: 0.97 }} onClick={() => nav(`/p/family/${m.id}`)} className="card overflow-hidden text-left">
            <div className="aspect-square bg-bg-2">
              <Avatar src={m.photo} name={m.name} size={400} className="!w-full !h-full !rounded-none" />
            </div>
            <div className="p-3">
              <div className="text-xl font-extrabold leading-tight">{m.name}</div>
              <div className="text-muted font-bold">{t(`rel.${m.relation}`)}</div>
              {(m.voiceUrl || m.voiceNote) && (
                <div className="mt-2 inline-flex items-center gap-1.5 text-primary font-extrabold">
                  <Volume2 size={18} /> {t('home.playMessage')}
                </div>
              )}
            </div>
          </motion.button>
        ))}
      </div>
      {user!.prefs.voiceEnabled && <TalkButton big />}
      {!user!.prefs.sections?.includes('games') && <GamesEntry big />}
      <ContactButton big />
    </div>
  )
}

export function Progress({ done, total, size = 56 }: { done: number; total: number; size?: number }) {
  const r = size / 2 - 5
  const c = 2 * Math.PI * r
  const p = total ? done / total : 0
  return (
    <svg width={size} height={size} className="shrink-0 -rotate-90">
      <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--bg-2)" strokeWidth="7" fill="none" />
      <motion.circle cx={size / 2} cy={size / 2} r={r} stroke="var(--primary)" strokeWidth="7" fill="none" strokeLinecap="round" strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - p) }} transition={{ duration: 0.9 }} />
    </svg>
  )
}
