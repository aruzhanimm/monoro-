import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ListChecks, Moon, Sun, Footprints, CalendarX } from 'lucide-react'
import { useT } from '../../i18n'
import { useAuth } from '../../lib/auth'
import { useToday, useRoutines } from '../../lib/hooks'
import { addDaysYmd, ymd } from '../../lib/format'
import { Segmented, Skeleton, ErrorState, Empty, Card, IconBubble } from '../../components/ui'
import { TaskCard, VisitCard, PageHeader } from './parts'

export function Day() {
  const { t } = useT()
  const nav = useNavigate()
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const [which, setWhich] = useState<'today' | 'tomorrow'>('today')
  const today = ymd(Date.now(), user?.timezone)
  const tomorrow = addDaysYmd(today, 1)
  const explicit = params.get('date')
  const date = explicit && /^\d{4}-\d{2}-\d{2}$/.test(explicit) ? explicit : which === 'tomorrow' ? tomorrow : undefined
  const q = useToday(date)
  const routines = useRoutines()
  const d = q.data
  return (
    <div className="max-w-xl mx-auto px-4 pt-safe pb-6">
      <PageHeader title={t('day.title')} />
      <Segmented
        size="lg"
        value={date === tomorrow ? 'tomorrow' : 'today'}
        onChange={(value) => { setWhich(value); setParams({}, { replace: true }) }}
        options={[
          { value: 'today', label: t('common.today') },
          { value: 'tomorrow', label: t('common.tomorrow') },
        ]}
      />
      <div className="flex flex-col gap-3 mt-4">
        {q.isLoading && [0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)}
        {q.isError && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
        {d && d.events.length > 0 && <div className="text-sm font-extrabold text-muted uppercase tracking-wide mt-1 px-1">{t('day.visits')}</div>}
        {d?.events.map((e) => <VisitCard key={e.id} ev={e} />)}
        {d && d.occurrences.length > 0 && <div className="text-sm font-extrabold text-muted uppercase tracking-wide mt-2 px-1">{t('day.tasks')}</div>}
        {d?.occurrences.map((o) => <TaskCard key={o.id} occ={o} />)}
        {d && !d.occurrences.length && !d.events.length && <Empty icon={CalendarX} title={t('day.empty')} />}
      </div>
      {(routines.data?.routines.length || 0) > 0 && (
        <>
          <div className="text-sm font-extrabold text-muted uppercase tracking-wide mt-6 mb-2 px-1">{t('day.routines')}</div>
          <div className="grid grid-cols-2 gap-3">
            {routines.data!.routines.map((r) => (
              <Card key={r.id} onClick={() => nav(`/p/routine/${r.id}`)} className="p-4 flex flex-col gap-2">
                <IconBubble icon={r.icon === 'moon' ? Moon : r.icon === 'footprints' ? Footprints : r.icon === 'sun' ? Sun : ListChecks} tone="sky" />
                <div className="font-extrabold leading-tight">{r.title}</div>
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
