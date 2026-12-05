import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Plus, CalendarPlus, Trash2, Repeat, Pill, Eye } from 'lucide-react'
import { useT } from '../../i18n'
import { api } from '../../lib/api'
import { useFamily } from '../../lib/hooks'
import { fmtTime, ymd, addDaysYmd, whoPhrase, fmtDayMonth, fmtWeekday } from '../../lib/format'
import { Button, Card, CATEGORY, IconBubble, StatusPill, Sheet, Field, Segmented, Toggle, Confirm, Skeleton, useToast, cx } from '../../components/ui'
import { Avatar } from '../../components/People'
import { PhotoInput } from '../../components/MediaInput'
import { H2 } from './Overview'
import type { Task, Ev } from '../../lib/types'

const CATS = ['medication', 'meal', 'water', 'walk', 'meeting', 'doctor', 'rest', 'chores', 'personal']
const KINDS = ['visit', 'appointment', 'doctor', 'call', 'personal', 'outing']
const WD = [1, 2, 3, 4, 5, 6, 0]

export function CalendarPage() {
  const { t, lang } = useT()
  const [from, setFrom] = useState(ymd(Date.now()))
  const [sel, setSel] = useState(ymd(Date.now()))
  const [taskEdit, setTaskEdit] = useState<Task | null | 'new'>(null)
  const [evEdit, setEvEdit] = useState<Ev | null | 'new'>(null)
  const q = useQuery({ queryKey: ['calendar', from], queryFn: () => api(`/calendar?from=${from}&days=7`) })
  const days = q.data?.days || []
  const dayData = days.find((d: any) => d.date === sel) || days[0]
  const dateTs = (d: string) => new Date(`${d}T12:00:00`).getTime()
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-[1.9rem] font-semibold">{(t('cg.calendar'))}</h1>
        <div className="flex gap-2">
          <Button icon={Plus} onClick={() => setTaskEdit('new')}>{t('cg.addTask')}</Button>
          <Button variant="soft" icon={CalendarPlus} onClick={() => setEvEdit('new')}>{t('cg.addVisit')}</Button>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button className="w-11 h-11 rounded-xl bg-surface hairline grid place-items-center" onClick={() => { const f = addDaysYmd(from, -7); setFrom(f); setSel(f) }} aria-label="prev"><ChevronLeft /></button>
        <div className="flex-1 grid grid-cols-7 gap-1.5">
          {Array.from({ length: 7 }, (_, i) => addDaysYmd(from, i)).map((d) => {
            const dd = days.find((x: any) => x.date === d)
            const count = (dd?.occurrences.length || 0) + (dd?.events.length || 0)
            const isToday = d === ymd(Date.now())
            return (
              <button key={d} onClick={() => setSel(d)} className={cx('rounded-2xl py-2 flex flex-col items-center transition', sel === d ? 'bg-primary text-primary-ink shadow-soft' : 'bg-surface hairline')}>
                <span className="text-[0.7rem] font-bold uppercase opacity-80">{new Intl.DateTimeFormat(lang === 'kk' ? 'kk-KZ' : lang, { weekday: 'short' }).format(dateTs(d))}</span>
                <span className="text-lg font-black">{d.slice(8)}</span>
                <span className={cx('h-1.5 w-1.5 rounded-full mt-0.5', count ? (sel === d ? 'bg-white' : 'bg-primary') : 'bg-transparent', isToday && sel !== d && 'ring-2 ring-primary')} />
              </button>
            )
          })}
        </div>
        <button className="w-11 h-11 rounded-xl bg-surface hairline grid place-items-center" onClick={() => { const f = addDaysYmd(from, 7); setFrom(f); setSel(f) }} aria-label="next"><ChevronRight /></button>
      </div>

      {q.isLoading && <Skeleton className="h-64" />}
      {dayData && (
        <div className="grid lg:grid-cols-2 gap-5">
          <section>
            <H2>{fmtWeekday(dateTs(dayData.date), lang)}, {fmtDayMonth(dateTs(dayData.date), lang)} · {t('day.tasks')}</H2>
            <div className="flex flex-col gap-2">
              {dayData.occurrences.map((o: any) => {
                const meta = CATEGORY[o.task.category] || CATEGORY.personal
                return (
                  <Card key={o.id} onClick={() => setTaskEdit(o.task)} className="p-3 flex items-center gap-3">
                    <div className="w-12 text-right font-black tabular-nums">{fmtTime(o.scheduledAt, lang)}</div>
                    <IconBubble icon={meta.icon} tone={meta.tone} size={42} />
                    <div className="flex-1 min-w-0">
                      <div className="font-bold truncate">{o.task.title}</div>
                      <div className="text-xs text-muted flex items-center gap-1">
                        {o.task.recurrence !== 'none' && <Repeat size={12} />} {t(`task.${o.task.recurrence}`)} {o.task.createdByName && `· ${t('task.author', { name: o.task.createdByName })}`}
                      </div>
                    </div>
                    <StatusPill status={o.status} />
                  </Card>
                )
              })}
              {!dayData.occurrences.length && <div className="text-muted p-4 text-center card">{t('day.empty')}</div>}
            </div>
          </section>
          <section>
            <H2>{t('day.visits')}</H2>
            <div className="flex flex-col gap-2">
              {dayData.events.map((e: Ev) => (
                <Card key={e.id} onClick={() => setEvEdit(e)} className="p-3 flex items-center gap-3">
                  <div className="w-12 text-right font-black tabular-nums">{fmtTime(e.startsAt, lang)}</div>
                  {e.host ? <Avatar src={e.host.photo} name={e.host.name} size={42} /> : <IconBubble icon={CalendarPlus} tone="sun" size={42} />}
                  <div className="flex-1 min-w-0">
                    <div className="font-bold truncate">{e.title}</div>
                    <div className="text-xs text-muted">{t(`ev.kinds.${e.kind}`)}{e.location && ` · ${e.location}`}</div>
                  </div>
                  <StatusPill status={e.status} />
                </Card>
              ))}
              {!dayData.events.length && <div className="text-muted p-4 text-center card">—</div>}
            </div>
          </section>
        </div>
      )}
      <TaskForm open={!!taskEdit} task={taskEdit === 'new' ? null : taskEdit} defaultDate={sel} onClose={() => setTaskEdit(null)} />
      <EventForm open={!!evEdit} ev={evEdit === 'new' ? null : evEdit} defaultDate={sel} onClose={() => setEvEdit(null)} />
    </div>
  )
}

export function TaskForm({ open, onClose, task, defaultDate }: { open: boolean; onClose: () => void; task?: Task | null; defaultDate?: string }) {
  const { t, lang } = useT()
  const qc = useQueryClient()
  const toast = useToast()
  const routines = useQuery({ queryKey: ['routines'], queryFn: () => api('/routines'), enabled: open })
  const blank = { title: '', description: '', category: 'personal', priority: 'normal', time: '', startDate: defaultDate || ymd(Date.now()), recurrence: 'daily', weekdays: [] as number[], voiceReminder: true, escalate: true, repeatIntervalMin: null as number | null, maxRepeats: null as number | null, routineId: null as string | null }
  const [f, setF] = useState(blank)
  const [photo, setPhoto] = useState<string | null | undefined>()
  const [preview, setPreview] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [del, setDel] = useState(false)
  useEffect(() => {
    if (open) {
      setF(task ? { ...blank, ...task, description: task.description || '' } : { ...blank, startDate: defaultDate || ymd(Date.now()) })
      setPhoto(undefined)
      setPreview(task?.photo || null)
      setUploading(false)
    }
  }, [open, task?.id])
  const save = useMutation({
    mutationFn: () => {
      const body = { ...f, photo }
      return task ? api(`/tasks/${task.id}`, { method: 'PATCH', body }) : api('/tasks', { body })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['calendar'] })
      qc.invalidateQueries({ queryKey: ['today'] })
      toast({ title: t('common.saved'), tone: 'mint' })
      onClose()
    },
    onError: (e: any) => toast({ title: t(`errors.${e.code}`), tone: 'rose' }),
  })
  const remove = useMutation({
    mutationFn: () => api(`/tasks/${task!.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries()
      setDel(false)
      onClose()
    },
  })
  const up = (k: string, v: any) => setF((x) => ({ ...x, [k]: v }))
  return (
    <Sheet open={open} onClose={onClose} title={task ? t('task.edit') : t('task.new')}>
      <div className="flex flex-col gap-4">
        <Field label={t('task.title')}>
          <input className="field" value={f.title} onChange={(e) => up('title', e.target.value)} autoFocus />
        </Field>
        <Field label={t('task.description')}>
          <input className="field" value={f.description} onChange={(e) => up('description', e.target.value)} />
        </Field>
        <div className="flex flex-col gap-2">
          <div className="text-sm font-bold text-ink-2">{t('interaction.addPhoto')}</div>
          <PhotoInput value={preview} onBusy={setUploading} onChange={(id, url) => { setPhoto(id); setPreview(url) }} onRemove={() => { setPhoto(null); setPreview(null) }} />
        </div>
        <div>
          <div className="text-sm font-bold text-ink-2 mb-1.5">{t('task.category')}</div>
          <div className="grid grid-cols-3 gap-2">
            {CATS.map((c) => {
              const m = CATEGORY[c]
              return (
                <button key={c} onClick={() => up('category', c)} className={cx('rounded-2xl p-2.5 flex items-center gap-2 hairline font-bold text-sm', f.category === c && '!border-primary bg-primary-soft')}>
                  <IconBubble icon={m.icon} tone={m.tone} size={30} /> {t(`cat.${c}`)}
                </button>
              )
            })}
          </div>
          {f.category === 'medication' && (
            <div className="text-sm text-[#5b49c0] bg-lavender-soft rounded-xl p-2.5 mt-2 flex gap-2"><Pill size={16} className="shrink-0 mt-0.5" /> {t('task.medNote')}</div>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('task.time')}>
            <input type="time" className="field" value={f.time} onChange={(e) => up('time', e.target.value)} />
          </Field>
          <Field label={t('task.date')}>
            <input type="date" className="field" value={f.startDate} onChange={(e) => up('startDate', e.target.value)} />
          </Field>
        </div>
        <Field label={t('task.repeat')}>
          <Segmented value={f.recurrence} onChange={(v) => up('recurrence', v)} options={['none', 'daily', 'weekly'].map((r) => ({ value: r, label: t(`task.${r}`) }))} />
        </Field>
        {f.recurrence === 'weekly' && (
          <div className="flex gap-1.5">
            {WD.map((d) => (
              <button key={d} onClick={() => up('weekdays', f.weekdays.includes(d) ? f.weekdays.filter((x) => x !== d) : [...f.weekdays, d])} className={cx('flex-1 h-11 rounded-xl font-bold text-sm', f.weekdays.includes(d) ? 'bg-primary text-primary-ink' : 'bg-bg-2')}>
                {new Intl.DateTimeFormat(lang === 'kk' ? 'kk-KZ' : lang, { weekday: 'short' }).format(new Date(2024, 0, 7 + d))}
              </button>
            ))}
          </div>
        )}
        <Field label={t('task.priority')}>
          <Segmented value={f.priority} onChange={(v) => up('priority', v)} options={['low', 'normal', 'high'].map((r) => ({ value: r, label: t(`task.${r}`) }))} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={`${t('task.interval')} (${t('common.min')})`}>
            <input type="number" min={1} className="field" placeholder={t('task.default')} value={f.repeatIntervalMin ?? ''} onChange={(e) => up('repeatIntervalMin', e.target.value ? Number(e.target.value) : null)} />
          </Field>
          <Field label={t('task.maxRepeats')}>
            <input type="number" min={0} max={5} className="field" placeholder={t('task.default')} value={f.maxRepeats ?? ''} onChange={(e) => up('maxRepeats', e.target.value ? Number(e.target.value) : null)} />
          </Field>
        </div>
        {(routines.data?.routines?.length || 0) > 0 && (
          <Field label={t('task.routine')}>
            <select className="field" value={f.routineId || ''} onChange={(e) => up('routineId', e.target.value || null)}>
              <option value="">—</option>
              {routines.data.routines.map((r: any) => <option key={r.id} value={r.id}>{r.title}</option>)}
            </select>
          </Field>
        )}
        <div className="card px-4">
          <Toggle checked={f.voiceReminder} onChange={(v) => up('voiceReminder', v)} label={t('task.voice')} />
          <Toggle checked={f.escalate} onChange={(v) => up('escalate', v)} label={t('task.escalate')} />
        </div>
        <div className="flex gap-2">
          {task && <Button variant="outline" icon={Trash2} onClick={() => setDel(true)} className="text-rose">{t('common.delete')}</Button>}
          <Button full size="lg" loading={save.isPending} disabled={!f.title || !f.time || uploading} onClick={() => save.mutate()}>{t('common.save')}</Button>
        </div>
      </div>
      <Confirm open={del} danger title={t('common.delete')} body={t('task.deleteConfirm')} confirmLabel={t('common.delete')} onClose={() => setDel(false)} onConfirm={() => remove.mutate()} />
    </Sheet>
  )
}

function toLocalInput(ts: number) {
  const d = new Date(ts)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function EventForm({ open, onClose, ev, defaultDate }: { open: boolean; onClose: () => void; ev?: Ev | null; defaultDate?: string }) {
  const { t, lang } = useT()
  const qc = useQueryClient()
  const toast = useToast()
  const fam = useFamily()
  const blank = { title: '', description: '', kind: 'visit', when: `${defaultDate || ymd(Date.now())}T18:00`, location: '', hostMemberId: '', status: 'planned', remindBeforeMin: 60 }
  const [f, setF] = useState(blank)
  const [del, setDel] = useState(false)
  useEffect(() => {
    if (open)
      setF(ev ? { title: ev.title, description: ev.description || '', kind: ev.kind, when: toLocalInput(ev.startsAt), location: ev.location || '', hostMemberId: ev.host?.id || '', status: ev.status, remindBeforeMin: ev.remindBeforeMin } : { ...blank, when: `${defaultDate || ymd(Date.now())}T18:00` })
  }, [open, ev?.id])
  const up = (k: string, v: any) => setF((x) => ({ ...x, [k]: v }))
  const host = fam.data?.members.find((m) => m.id === f.hostMemberId)
  const body = () => ({ title: f.title || (host ? `${host.name}` : ''), description: f.description, kind: f.kind, startsAt: new Date(f.when).getTime(), location: f.location, hostMemberId: f.hostMemberId || null, participants: f.hostMemberId ? [f.hostMemberId] : [], status: f.status, remindBeforeMin: f.remindBeforeMin })
  const save = useMutation({
    mutationFn: () => (ev ? api(`/events/${ev.id}`, { method: 'PATCH', body: body() }) : api('/events', { body: body() })),
    onSuccess: () => {
      qc.invalidateQueries()
      toast({ title: t('common.saved'), tone: 'mint' })
      onClose()
    },
    onError: (e: any) => toast({ title: t(`errors.${e.code}`), tone: 'rose' }),
  })
  const preview = host ? `${t('home.visitToday', { time: f.when ? fmtTime(new Date(f.when).getTime(), lang) : '—', who: whoPhrase(host, t) })}` : f.title
  return (
    <Sheet open={open} onClose={onClose} title={ev ? t('ev.edit') : t('ev.new')}>
      <div className="flex flex-col gap-4">
        <Field label={t('ev.who')}>
          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
            <button onClick={() => up('hostMemberId', '')} className={cx('shrink-0 px-3 rounded-2xl hairline font-bold text-sm h-[84px] w-20', !f.hostMemberId && '!border-primary bg-primary-soft')}>{t('ev.nobody')}</button>
            {fam.data?.members.map((m) => (
              <button key={m.id} onClick={() => up('hostMemberId', m.id)} className={cx('shrink-0 flex flex-col items-center gap-1 p-1.5 rounded-2xl hairline w-20', f.hostMemberId === m.id && '!border-primary bg-primary-soft')}>
                <Avatar src={m.photo} name={m.name} size={48} />
                <span className="text-xs font-bold truncate w-full text-center">{m.name}</span>
              </button>
            ))}
          </div>
        </Field>
        <Field label={t('ev.title')}>
          <input className="field" value={f.title} onChange={(e) => up('title', e.target.value)} placeholder={host ? `${host.name} — ${t('ev.kinds.visit')}` : ''} />
        </Field>
        <Field label={t('ev.kind')}>
          <select className="field" value={f.kind} onChange={(e) => up('kind', e.target.value)}>
            {KINDS.map((k) => <option key={k} value={k}>{t(`ev.kinds.${k}`)}</option>)}
          </select>
        </Field>
        <Field label={t('ev.when')}>
          <input type="datetime-local" className="field" value={f.when} onChange={(e) => up('when', e.target.value)} />
        </Field>
        <Field label={t('ev.where')}>
          <input className="field" value={f.location} onChange={(e) => up('location', e.target.value)} />
        </Field>
        <Field label={t('ev.notes')}>
          <textarea className="field min-h-20" value={f.description} onChange={(e) => up('description', e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('ev.status')}>
            <Segmented value={f.status} onChange={(v) => up('status', v)} options={[{ value: 'planned', label: t('status.planned') }, { value: 'confirmed', label: t('status.confirmed') }]} />
          </Field>
          <Field label={`${t('ev.remind')} (${t('common.min')})`}>
            <input type="number" className="field" value={f.remindBeforeMin} onChange={(e) => up('remindBeforeMin', Number(e.target.value))} />
          </Field>
        </div>
        {preview && (
          <div className="rounded-2xl bg-sun-soft p-3 flex items-center gap-3">
            <Eye className="text-[#986c07] shrink-0" />
            <div>
              <div className="text-xs font-extrabold text-[#986c07] uppercase">{t('ev.preview')}</div>
              <div className="font-bold">{preview}</div>
            </div>
          </div>
        )}
        <div className="flex gap-2">
          {ev && <Button variant="outline" icon={Trash2} className="text-rose" onClick={() => setDel(true)}>{t('common.delete')}</Button>}
          <Button full size="lg" loading={save.isPending} disabled={!f.when || (!f.title && !host)} onClick={() => save.mutate()}>{t('common.save')}</Button>
        </div>
      </div>
      <Confirm open={del} danger title={t('common.delete')} body={t('ev.deleteConfirm')} confirmLabel={t('common.delete')} onClose={() => setDel(false)} onConfirm={async () => { await api(`/events/${ev!.id}`, { method: 'DELETE' }); qc.invalidateQueries(); setDel(false); onClose() }} />
    </Sheet>
  )
}
