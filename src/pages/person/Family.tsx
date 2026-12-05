import { motion } from 'framer-motion'
import { useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Phone, Play, Pause, Info, CalendarHeart, Users, BookHeart, Volume2 } from 'lucide-react'
import { useT } from '../../i18n'
import { useFamily, useMember, useMemories } from '../../lib/hooks'
import { fmtShort, whoPhrase } from '../../lib/format'
import { Skeleton, ErrorState, Empty, Button, Card, cx } from '../../components/ui'
import { Avatar, Photo } from '../../components/People'
import { useAuth } from '../../lib/auth'
import { ListenButton, PageHeader, useSpeaker } from './parts'
import type { Member } from '../../lib/types'

export function Family() {
  const { t } = useT()
  const nav = useNavigate()
  const q = useFamily()
  const { user } = useAuth()
  const simple = user!.prefs.mode !== 'independent'
  return (
    <div className="max-w-xl mx-auto px-4 pt-safe pb-6">
      <PageHeader
        title={t('family.title')}
        subtitle={t('family.subtitle')}
        right={
          !simple && (
            <Button size="sm" variant="soft" icon={BookHeart} onClick={() => nav('/p/memories')}>
              {t('nav.memories')}
            </Button>
          )
        }
      />
      {q.isLoading && <div className="grid grid-cols-2 gap-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="aspect-[3/4]" />)}</div>}
      {q.isError && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      {q.data && !q.data.members.length && <Empty icon={Users} title={t('family.empty')} />}
      <div className={cx('grid gap-3', simple ? 'grid-cols-1' : 'grid-cols-2')}>
        {q.data?.members.map((m, i) => (
          <motion.button key={m.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} whileTap={{ scale: 0.97 }} onClick={() => nav(`/p/family/${m.id}`)} className={cx('card overflow-hidden text-left', simple && 'flex items-center gap-4 p-3')}>
            {simple ? (
              <>
                <Avatar src={m.photo} name={m.name} size={104} />
                <div>
                  <div className="text-2xl font-extrabold">{m.name}</div>
                  <div className="text-lg text-muted font-bold">{t(`rel.${m.relation}`)}</div>
                </div>
              </>
            ) : (
              <>
                <div className="aspect-square bg-bg-2">
                  <Avatar src={m.photo} name={m.name} size={400} className="!w-full !h-full !rounded-none" />
                </div>
                <div className="p-3.5">
                  <div className="text-xl font-extrabold leading-tight">{m.name}</div>
                  <div className="text-muted font-bold">{t(`rel.${m.relation}`)}</div>
                </div>
              </>
            )}
          </motion.button>
        ))}
      </div>
    </div>
  )
}

export function VoicePlayer({ m }: { m: Member }) {
  const { t } = useT()
  const ref = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const { say, speaking, stop } = useSpeaker()
  if (!m.voiceUrl && !m.voiceNote) return null
  const toggle = () => {
    if (m.voiceUrl) {
      const a = ref.current!
      if (playing) a.pause()
      else a.play()
    } else if (speaking) stop()
    else say(m.voiceNote!, { force: true })
  }
  const on = playing || speaking
  return (
    <div className="card p-4 bg-peach-soft/60 flex items-center gap-4">
      <button onClick={toggle} className="w-16 h-16 rounded-full bg-peach text-white grid place-items-center shrink-0 shadow-soft" aria-label={t('family.listen')}>
        {on ? <Pause size={30} /> : <Play size={30} className="ml-1" />}
      </button>
      <div className="flex-1 min-w-0">
        <div className="font-extrabold text-lg">{t('family.voiceMsg', { name: m.name })}</div>
        {m.voiceNote && <div className="text-ink-2 italic">“{m.voiceNote}”</div>}
        {on && (
          <div className="flex gap-1 items-end h-5 mt-1">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <motion.div key={i} className="w-1.5 rounded bg-peach" animate={{ height: [6, 20, 8] }} transition={{ duration: 0.7, repeat: Infinity, delay: i * 0.1 }} />
            ))}
          </div>
        )}
      </div>
      {m.voiceUrl && <audio ref={ref} src={m.voiceUrl} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />}
    </div>
  )
}

export function MemberPage() {
  const { id } = useParams()
  const nav = useNavigate()
  const { t, lang } = useT()
  const q = useMember(id)
  const m = q.data?.member
  const about = m ? `${m.name} — ${whoPhrase(m, t)}. ${m.description || ''} ${m.importantInfo || ''}` : ''
  return (
    <div className="max-w-xl mx-auto px-4 pt-safe pb-6">
      <div className="pt-4">
        <button onClick={() => nav(-1)} className="w-12 h-12 rounded-2xl bg-surface hairline grid place-items-center" aria-label={t('common.back')}>
          <ArrowLeft />
        </button>
      </div>
      {q.isLoading && <Skeleton className="h-96 mt-4" />}
      {q.isError && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      {m && (
        <div className="flex flex-col gap-4 mt-2">
          <div className="flex flex-col items-center text-center">
            <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
              <Avatar src={m.photo} name={m.name} size={220} ring />
            </motion.div>
            <h1 className="font-display text-[2.2rem] font-semibold mt-3 leading-none">{m.name}</h1>
            <div className="text-xl font-extrabold text-primary mt-1 capitalize">{t(`relYour.${m.relation}`) || t(`rel.${m.relation}`)}</div>
          </div>
          {m.description && <p className="text-xl leading-relaxed text-center text-ink-2">{m.description}</p>}
          <div className="grid grid-cols-2 gap-3">
            {m.phone ? (
              <a href={`tel:${m.phone}`} className="min-h-16 rounded-[22px] bg-primary text-primary-ink font-extrabold text-lg flex items-center justify-center gap-2 shadow-soft">
                <Phone /> {t('family.call')}
              </a>
            ) : (
              <div className="min-h-16 rounded-[22px] bg-bg-2 text-muted font-bold flex items-center justify-center text-center px-2">{t('family.noPhone')}</div>
            )}
            <ListenButton text={about} big />
          </div>
          <VoicePlayer m={m} />
          {m.importantInfo && (
            <Card className="p-4 flex gap-3">
              <Info className="text-primary shrink-0 mt-0.5" />
              <div>
                <div className="font-extrabold">{t('family.important')}</div>
                <div className="text-ink-2 text-lg">{m.importantInfo}</div>
              </div>
            </Card>
          )}
          {m.nextEvent && (
            <Card onClick={() => nav(`/p/event/${m.nextEvent!.id}`)} className="p-4 flex gap-3 items-center">
              <CalendarHeart className="text-[#986c07] shrink-0" />
              <div>
                <div className="font-extrabold">{t('family.nextVisit')}</div>
                <div className="text-ink-2 text-lg">{fmtShort(m.nextEvent.startsAt, lang)} · {m.nextEvent.title}</div>
              </div>
            </Card>
          )}
          {(q.data?.memories.length || 0) > 0 && (
            <>
              <div className="text-sm font-extrabold text-muted uppercase tracking-wide px-1 mt-2">{t('family.memories')}</div>
              <div className="flex gap-3 overflow-x-auto no-scrollbar -mx-4 px-4 pb-1">
                {q.data!.memories.map((mem) => (
                  <Card key={mem.id} className="min-w-[15rem] overflow-hidden" onClick={() => nav('/p/memories')}>
                    <Photo src={mem.photo} alt={mem.title} className="aspect-[16/10] w-full" />
                    <div className="p-3">
                      <div className="font-extrabold">{mem.title}</div>
                      <div className="text-sm text-muted">{mem.dateLabel}</div>
                    </div>
                  </Card>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

/** Memory timeline — gentle browsing of confirmed family memories. Never a quiz. */
export function Memories() {
  const { t } = useT()
  const nav = useNavigate()
  const q = useMemories()
  const fam = useFamily()
  const names = (ids: string[]) => ids.map((i) => fam.data?.members.find((m) => m.id === i)).filter(Boolean) as Member[]
  return (
    <div className="max-w-xl mx-auto px-4 pt-safe pb-6">
      <div className="pt-4">
        <button onClick={() => nav(-1)} className="w-12 h-12 rounded-2xl bg-surface hairline grid place-items-center" aria-label={t('common.back')}>
          <ArrowLeft />
        </button>
      </div>
      <PageHeader title={t('family.timeline')} subtitle={t('family.timelineSub')} />
      {q.isLoading && <Skeleton className="h-72" />}
      {q.data && !q.data.memories.filter((m) => m.confirmed).length && <Empty icon={BookHeart} title={t('family.noMemories')} />}
      <div className="relative pl-7">
        <div className="absolute left-2.5 top-2 bottom-2 w-1 rounded-full bg-line" />
        {q.data?.memories
          .filter((m) => m.confirmed)
          .map((m, i) => (
            <motion.div key={m.id} initial={{ opacity: 0, x: 16 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.04 }} className="relative mb-5">
              <div className="absolute -left-[1.55rem] top-5 w-5 h-5 rounded-full bg-primary border-4 border-bg" />
              <div className="text-sm font-black text-primary uppercase tracking-wide mb-1.5">{m.dateLabel}</div>
              <div className="card overflow-hidden">
                <Photo src={m.photo} alt={m.title} className="aspect-[16/9] w-full" />
                <div className="p-4">
                  <div className="text-xl font-extrabold">{m.title}</div>
                  {m.description && <p className="text-ink-2 text-lg mt-1">{m.description}</p>}
                  <div className="flex items-center gap-2 mt-3 flex-wrap">
                    {names(m.participants).map((p) => (
                      <button key={p.id} onClick={() => nav(`/p/family/${p.id}`)} className="flex items-center gap-1.5 pr-3 rounded-full bg-bg-2 font-bold text-sm">
                        <Avatar src={p.photo} name={p.name} size={30} /> {p.name}
                      </button>
                    ))}
                  </div>
                  <div className="mt-3 flex gap-2">
                    {m.audioUrl ? <audio src={m.audioUrl} controls className="w-full" /> : <ListenButton text={`${m.title}. ${m.dateLabel || ''}. ${m.description || ''}`} />}
                  </div>
                </div>
              </div>
            </motion.div>
          ))}
      </div>
    </div>
  )
}
export { Volume2 }
