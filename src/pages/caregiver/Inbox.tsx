import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { Bell, CheckCheck, LifeBuoy, Eye, Check, AlertTriangle, MessageSquare, PhoneCall, Cpu, CalendarCheck, Mail, Activity as ActivityIcon } from 'lucide-react'
import { useT } from '../../i18n'
import { api } from '../../lib/api'
import { relTime, fmtShort } from '../../lib/format'
import { Button, Card, Empty, IconBubble, Skeleton, Badge, cx, CATEGORY } from '../../components/ui'
import { H2 } from './Overview'

const NI: Record<string, [any, any]> = {
  escalation: [AlertTriangle, 'peach'],
  task_help: [LifeBuoy, 'rose'],
  contact_help: [LifeBuoy, 'rose'],
  contact_callback: [PhoneCall, 'sky'],
  contact_message: [MessageSquare, 'lavender'],
  device_alert: [Cpu, 'sun'],
  task_done: [Check, 'mint'],
  connect_ok: [CheckCheck, 'mint'],
  test: [Bell, 'neutral'],
}

export function Inbox() {
  const { t, lang } = useT()
  const nav = useNavigate()
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['notifications'], queryFn: () => api('/notifications') })
  const help = useQuery({ queryKey: ['help'], queryFn: () => api('/help') })
  const readAll = async () => {
    await api('/notifications/read', { body: {} })
    qc.invalidateQueries({ queryKey: ['notifications'] })
  }
  const helpAct = async (id: string, a: string) => {
    await api(`/help/${id}/${a}`, { body: {} })
    qc.invalidateQueries({ queryKey: ['help'] })
  }
  const openReq = (help.data?.requests || []).filter((r: any) => r.status !== 'resolved')
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-[1.9rem] font-semibold">{t('notif.title')}</h1>
        <Button size="sm" variant="soft" icon={CheckCheck} onClick={readAll}>{t('notif.markRead')}</Button>
      </div>
      {openReq.length > 0 && (
        <section>
          <H2>{t('notif.help')}</H2>
          <div className="grid md:grid-cols-2 gap-3">
            {openReq.map((r: any) => (
              <Card key={r.id} className={cx('p-4', r.kind === 'help' && '!border-rose')}>
                <div className="flex items-start gap-3">
                  <IconBubble icon={r.kind === 'help' ? LifeBuoy : r.kind === 'callback' ? PhoneCall : MessageSquare} tone={r.kind === 'help' ? 'rose' : 'sky'} />
                  <div className="flex-1">
                    <div className="font-extrabold">{t(`activity.types.contact_${r.kind}`)}</div>
                    {r.message && <div className="text-ink-2">“{r.message}”</div>}
                    <div className="text-xs text-muted mt-1">{relTime(r.created_at, lang)} · {t(`notif.statuses.${r.status}`)}</div>
                  </div>
                </div>
                <div className="flex gap-2 mt-3">
                  {r.status !== 'seen' && <Button size="sm" variant="soft" icon={Eye} onClick={() => helpAct(r.id, 'seen')}>{t('notif.seen')}</Button>}
                  <Button size="sm" icon={Check} onClick={() => helpAct(r.id, 'resolve')}>{t('notif.resolve')}</Button>
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}
      <section>
        {q.isLoading && <Skeleton className="h-60" />}
        {q.data && !q.data.notifications.length && <Empty icon={Bell} title={t('notif.empty')} />}
        <div className="flex flex-col gap-2">
          {q.data?.notifications.map((n: any, i: number) => {
            const [Icon, tone] = NI[n.type] || [Bell, 'neutral']
            return (
              <motion.article key={n.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 10) * 0.02 }} className={cx('card p-4 flex items-start gap-3 text-left', !n.readAt && 'bg-primary-soft/40')}>
                <IconBubble icon={Icon} tone={tone} size={44} />
                <div className="flex-1 min-w-0">
                  <div className="font-extrabold">{n.title}</div>
                  {n.body && <div className="text-ink-2 text-[0.95rem]">{n.body}</div>}
                  {n.data?.audioUrl && <audio src={n.data.audioUrl} controls preload="metadata" className="mt-3 w-full" aria-label={t('interaction.voiceMessage')} />}
                  <div className="text-xs text-muted mt-1">{relTime(n.createdAt, lang)}</div>
                  {n.data?.url && n.data.url !== '/c/notifications' && <Button size="sm" variant="ghost" onClick={() => nav(n.data.url)}>{t('common.seeAll')}</Button>}
                </div>
                {!n.readAt && <span className="w-2.5 h-2.5 rounded-full bg-primary mt-2" />}
              </motion.article>
            )
          })}
        </div>
      </section>
    </div>
  )
}

const ACT_ICON: Record<string, [any, any]> = {
  task_done: [Check, 'mint'], task_caregiver_confirm: [CheckCheck, 'mint'], not_confirmed: [AlertTriangle, 'peach'], task_help: [LifeBuoy, 'rose'], reminder_sent: [Bell, 'sky'],
  event_created: [CalendarCheck, 'sun'], family_note_sent: [Mail, 'lavender'], device_event: [Cpu, 'sun'],
}

export function ActivityPage() {
  const { t, lang } = useT()
  const sum = useQuery({ queryKey: ['insights', 'summary', 'week', lang], queryFn: () => api(`/assistant/insights/summary?range=week&lang=${lang}`) })
  const act = useQuery({ queryKey: ['activity', 'all'], queryFn: () => api('/activity?limit=150') })
  const ai = useQuery({ queryKey: ['insights', 'assistant'], queryFn: () => api('/assistant/insights/assistant') })
  const s = sum.data
  const max = Math.max(1, ...(s?.series || []).map((d: any) => d.total))
  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-display text-[1.9rem] font-semibold">{t('cg.activity')}</h1>
      <div className="grid lg:grid-cols-[1.4fr_1fr] gap-4">
        <Card className="p-5">
          <H2>{t('cg.weekly')}</H2>
          {!s ? (
            <Skeleton className="h-48" />
          ) : (
            <>
              <div className="flex items-end gap-2 h-48" role="img" aria-label={t('cg.weekly')}>
                {s.series.map((d: any) => {
                  const h = (v: number) => `${(v / max) * 100}%`
                  return (
                    <div key={d.date} className="flex-1 flex flex-col items-center gap-1.5 h-full">
                      <div className="flex-1 w-full flex flex-col justify-end rounded-xl bg-bg-2 overflow-hidden" title={`${d.confirmed}/${d.total}`}>
                        <motion.div initial={{ height: 0 }} animate={{ height: h(d.total - d.confirmed - d.notConfirmed - d.needsHelp) }} className="bg-line" />
                        <motion.div initial={{ height: 0 }} animate={{ height: h(d.notConfirmed + d.needsHelp) }} className="bg-peach" />
                        <motion.div initial={{ height: 0 }} animate={{ height: h(d.confirmed) }} className="bg-primary" />
                      </div>
                      <div className="text-xs font-bold text-muted">{new Intl.DateTimeFormat(lang === 'kk' ? 'kk-KZ' : lang, { weekday: 'short' }).format(new Date(`${d.date}T12:00`))}</div>
                    </div>
                  )
                })}
              </div>
              <div className="flex gap-4 mt-3 text-sm font-bold text-ink-2 flex-wrap">
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-primary" /> {t('cg.confirmed')}</span>
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-peach" /> {t('cg.notConfirmed')}</span>
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-line" /> {t('cg.open')}</span>
              </div>
            </>
          )}
        </Card>
        <Card className="p-5">
          <H2>{t('cg.byCategory')}</H2>
          <div className="flex flex-col gap-3">
            {Object.entries(s?.byCategory || {}).map(([c, v]: any) => {
              const m = CATEGORY[c] || CATEGORY.personal
              return (
                <div key={c} className="flex items-center gap-3">
                  <IconBubble icon={m.icon} tone={m.tone} size={34} />
                  <div className="flex-1">
                    <div className="flex justify-between text-sm font-bold"><span>{t(`cat.${c}`)}</span><span>{v.confirmed}/{v.total}</span></div>
                    <div className="h-2.5 rounded-full bg-bg-2 mt-1 overflow-hidden"><motion.div className="h-full bg-primary rounded-full" initial={{ width: 0 }} animate={{ width: `${(v.confirmed / v.total) * 100}%` }} /></div>
                  </div>
                </div>
              )
            })}
          </div>
          <p className="text-xs text-muted mt-3">{t('cg.obsNote')}</p>
        </Card>
      </div>
      <div className="grid lg:grid-cols-[1.4fr_1fr] gap-4">
        <section>
          <H2>{t('activity.history')}</H2>
          <Card className="p-2 max-h-[640px] overflow-y-auto">
            {act.isLoading && <Skeleton className="h-60" />}
            {act.data?.activity
              .filter((a: any) => !a.type.startsWith('signal_'))
              .map((a: any) => {
                const [Icon, tone] = ACT_ICON[a.type] || [ActivityIcon, 'neutral']
                return (
                  <div key={a.id} className="flex items-center gap-3 px-3 py-2.5 border-b border-line last:border-0">
                    <IconBubble icon={Icon} tone={tone} size={34} />
                    <div className="flex-1 min-w-0">
                      <div className="font-bold text-[0.95rem]">
                        {t(`activity.types.${a.type}`)}
                        {a.data?.title && <span className="font-semibold text-ink-2"> · {a.data.title}</span>}
                        {a.data?.type && <span className="font-semibold text-ink-2"> · {t(`sh.events.${a.data.type}`)}</span>}
                        {a.data?.simulated && <Badge tone="sun" className="ml-1">{t('common.simulated')}</Badge>}
                      </div>
                      <div className="text-xs text-muted">{a.actorName ? `${a.actorName} · ` : ''}{fmtShort(a.createdAt, lang)}</div>
                    </div>
                  </div>
                )
              })}
          </Card>
        </section>
        <Card className="p-5 h-fit">
          <H2>{t('cg.assistantUse')}</H2>
          {ai.data && (
            <>
              <div className="text-4xl font-black">{ai.data.questions7d} <span className="text-base font-bold text-muted">{t('cg.questions')}</span></div>
              <div className="flex flex-wrap gap-1.5 mt-3">
                {Object.entries(ai.data.topics).map(([k, v]: any) => <Badge key={k} tone="lavender">{k.replace(/_/g, ' ')} · {v}</Badge>)}
              </div>
              {ai.data.avgLatencyMs !== null && <div className="text-sm text-muted mt-3">~{ai.data.avgLatencyMs} ms</div>}
            </>
          )}
          <p className="text-sm text-muted mt-3">{t('cg.privacyNote')}</p>
        </Card>
      </div>
    </div>
  )
}
