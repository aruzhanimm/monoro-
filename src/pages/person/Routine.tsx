import { motion, AnimatePresence } from 'framer-motion'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { X, Check, Volume2, RotateCcw, MapPin, ExternalLink } from 'lucide-react'
import { useT } from '../../i18n'
import { useAuth } from '../../lib/auth'
import { api } from '../../lib/api'
import { Helper, Skeleton, Button, Sheet } from '../../components/ui'
import { Photo } from '../../components/People'
import { useSpeaker } from './parts'
import { signal } from '../../lib/hooks'
import type { Routine } from '../../lib/types'

/** Guided routine: ONE step on screen, read aloud, big "Done". No timers, no pressure. */
export function RoutinePage() {
  const { id } = useParams()
  const nav = useNavigate()
  const { t } = useT()
  const { user } = useAuth()
  const q = useQuery<{ routine: Routine }>({ queryKey: ['routine', id], queryFn: () => api(`/routines/${id}`) })
  const [i, setI] = useState(0)
  const [mapOpen, setMapOpen] = useState(false)
  const { say, speaking, stop } = useSpeaker()
  const r = q.data?.routine
  const finished = r && i >= r.steps.length
  useEffect(() => {
    if (!r) return
    if (finished) {
      say(`${t('routine.finish')} ${t('routine.finishBody')}`)
      api(`/routines/${r.id}/complete`, { body: {} }).catch(() => {})
    } else say(r.steps[i].text)
  }, [r?.id, i])
  return (
    <div className="min-h-dvh bg-bg flex flex-col">
      <div className="max-w-xl w-full mx-auto px-5 pt-safe flex flex-col flex-1">
        <div className="flex items-center justify-between pt-4">
          <div className="font-extrabold text-lg">{r?.title || t('routine.title')}</div>
          <button onClick={() => { stop(); nav(-1) }} className="w-12 h-12 rounded-2xl bg-surface hairline grid place-items-center" aria-label={t('common.close')}>
            <X />
          </button>
        </div>
        {r && (
          <div className="flex gap-1.5 mt-4">
            {r.steps.map((_, k) => (
              <div key={k} className="h-2.5 flex-1 rounded-full" style={{ background: k < i ? 'var(--primary)' : k === i ? 'var(--primary-2)' : 'var(--bg-2)' }} />
            ))}
          </div>
        )}
        {q.isLoading && <Skeleton className="h-80 mt-6" />}
        <div className="flex-1 flex flex-col items-center justify-center text-center gap-4 py-6">
          <Helper prefs={user?.prefs} size={r && !finished && r.steps[i]?.photo ? 120 : 200} state={finished ? 'celebrating' : speaking ? 'speaking' : 'idle'} />
          <AnimatePresence mode="wait">
            {r && !finished && (
              <motion.div key={i} initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -40 }} className="w-full">
                <div className="text-muted font-extrabold">{t('routine.stepOf', { n: i + 1, total: r.steps.length })}</div>
                <div className="font-display text-[2rem] leading-tight font-semibold mt-2">{r.steps[i].text}</div>
                {r.steps[i].photo && <Photo src={r.steps[i].photo} alt={r.steps[i].text} className="mt-4 aspect-[3/2] w-full rounded-3xl shadow-soft" />}
              </motion.div>
            )}
            {finished && (
              <motion.div key="fin" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}>
                <div className="font-display text-[2.2rem] font-semibold">{t('routine.finish')}</div>
                <div className="text-xl text-ink-2 mt-1">{t('routine.finishBody')}</div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <div className="pb-safe flex flex-col gap-3 pb-6">
          {r && !finished && (
            <motion.button whileTap={{ scale: 0.97 }} onClick={() => { signal('routine_step'); setI((x) => x + 1) }} className="min-h-24 rounded-[30px] bg-primary text-primary-ink shadow-lift flex items-center justify-center gap-3 text-[1.7rem] font-extrabold">
              <Check size={36} strokeWidth={3} /> {t('routine.next')}
            </motion.button>
          )}
          {r && !finished && (
            <Button size="lg" variant="soft" icon={Volume2} onClick={() => { say(r.steps[i].text, { force: true }); signal('replay_audio') }}>
              {t('routine.listen')}
            </Button>
          )}
          {r?.icon === 'footprints' && <Button variant="surface" icon={MapPin} onClick={() => setMapOpen(true)}>{t('interaction.walkMap')}</Button>}
          {finished && (
            <>
              <Button size="xl" onClick={() => nav(-1)}>{t('common.done')}</Button>
              <Button size="lg" variant="surface" icon={RotateCcw} onClick={() => setI(0)}>{t('routine.restart')}</Button>
            </>
          )}
        </div>
      </div>
      <Sheet open={mapOpen} onClose={() => setMapOpen(false)} title={t('interaction.walkMap')}>
        {user?.isDemo && (
          <>
            <h2 className="mb-2 font-extrabold">{t('interaction.walkPlace')}</h2>
            <iframe
              title={t('interaction.walkPlace')}
              src="https://maps.google.com/maps?q=43.2231%2C76.9205&z=15&output=embed"
              className="mb-3 h-64 w-full rounded-2xl border border-line"
              referrerPolicy="no-referrer"
            />
          </>
        )}
        <a href={mapsUrl(user?.isDemo ? DEMO_WALK : null, t('interaction.parkQuery'))} target="_blank" rel="noopener noreferrer" className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-primary px-4 font-extrabold text-primary-ink">
          <ExternalLink size={18} /> {t(user?.isDemo ? 'interaction.openMap' : 'interaction.findPark')}
        </a>
        <a href={user?.isDemo ? 'https://2gis.kz/almaty/search/Ботанический%20сад' : 'https://2gis.kz/'} target="_blank" rel="noopener noreferrer" className="mt-2 flex min-h-11 items-center justify-center gap-2 rounded-2xl text-sm font-bold text-muted">
          {t('interaction.open2gis')}
        </a>
      </Sheet>
    </div>
  )
}

const DEMO_WALK = { lat: 43.2231, lng: 76.9205, name: 'Botanical Garden, Almaty' }

/** Opens the phone's own maps app: Apple Maps on iPhone/iPad, Google Maps elsewhere. */
function mapsUrl(place: { lat: number; lng: number; name: string } | null, query: string) {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  if (place) return ios ? `https://maps.apple.com/?ll=${place.lat},${place.lng}&q=${encodeURIComponent(place.name)}` : `https://www.google.com/maps/search/?api=1&query=${place.lat},${place.lng}`
  return ios ? `https://maps.apple.com/?q=${encodeURIComponent(query)}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
}
