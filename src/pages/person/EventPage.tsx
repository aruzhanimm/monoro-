import { useEffect, useRef } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, MapPin, Clock, CalendarDays } from 'lucide-react'
import { useT } from '../../i18n'
import { useEvent } from '../../lib/hooks'
import { fmtTime, fmtWeekday, fmtDayMonth, whoPhrase } from '../../lib/format'
import { Skeleton, ErrorState, StatusPill, Helper } from '../../components/ui'
import { Avatar } from '../../components/People'
import { useAuth } from '../../lib/auth'
import { ListenButton, useSpeaker } from './parts'

/** "Today at six in the evening your daughter Aigul will come" — with her photo, read aloud. */
export function EventPage() {
  const { id } = useParams()
  const nav = useNavigate()
  const { t, lang } = useT()
  const { user } = useAuth()
  const q = useEvent(id)
  const { say, speaking } = useSpeaker()
  const spoke = useRef(false)
  const ev = q.data?.event
  const who = ev?.host ? whoPhrase(ev.host, t) : null
  const sameDay = ev && new Date(ev.startsAt).toDateString() === new Date().toDateString()
  const dayWord = ev ? (sameDay ? t('common.today') : `${fmtWeekday(ev.startsAt, lang)}, ${fmtDayMonth(ev.startsAt, lang)}`) : ''
  const sentence = ev
    ? who && sameDay
      ? `${t('home.visitToday', { time: fmtTime(ev.startsAt, lang), who })}.`
      : who
        ? `${dayWord}, ${fmtTime(ev.startsAt, lang)}. ${t('event.comingTo', { who })}.`
        : `${dayWord}, ${fmtTime(ev.startsAt, lang)}: ${ev.title}.`
    : ''
  useEffect(() => {
    if (ev && !spoke.current) {
      spoke.current = true
      say(sentence)
    }
  }, [ev?.id])
  return (
    <div className="max-w-xl mx-auto px-4 pt-safe pb-8">
      <div className="pt-4">
        <button onClick={() => nav(-1)} className="w-12 h-12 rounded-2xl bg-surface hairline grid place-items-center" aria-label={t('common.back')}>
          <ArrowLeft />
        </button>
      </div>
      {q.isLoading && <Skeleton className="h-96 mt-4" />}
      {q.isError && <div className="mt-4"><ErrorState error={q.error} onRetry={() => q.refetch()} /></div>}
      {ev && (
        <div className="flex flex-col items-center text-center gap-4 mt-2">
          <div className="relative">
            {ev.host ? <Avatar src={ev.host.photo} name={ev.host.name} size={220} ring /> : <Helper prefs={user?.prefs} size={200} state="greeting" />}
            {ev.host && (
              <div className="absolute -bottom-3 -right-6">
                <Helper prefs={user?.prefs} size={96} state={speaking ? 'speaking' : 'greeting'} />
              </div>
            )}
          </div>
          <div className="mt-2">
            <StatusPill status={ev.status} />
          </div>
          <h1 className="font-display text-[1.9rem] leading-tight font-semibold">{who ? t('event.comingTo', { who }) : ev.title}</h1>
          <div className="card w-full p-5 flex flex-col gap-3 text-left text-lg">
            <div className="flex items-center gap-3 font-extrabold">
              <CalendarDays className="text-primary" /> {dayWord}
            </div>
            <div className="flex items-center gap-3 font-extrabold text-2xl">
              <Clock className="text-primary" /> {fmtTime(ev.startsAt, lang)}
            </div>
            {ev.location && (
              <div className="flex items-center gap-3 font-bold text-ink-2">
                <MapPin className="text-primary" /> {ev.location}
              </div>
            )}
            {ev.description && <p className="text-ink-2 border-t border-line pt-3">{ev.description}</p>}
            <div className="text-sm text-muted">{ev.status === 'confirmed' ? t('event.confirmed') : t('event.planned')}</div>
          </div>
          <ListenButton text={sentence} big className="w-full" />
        </div>
      )}
    </div>
  )
}
