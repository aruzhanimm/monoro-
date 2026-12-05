import { useEffect, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus, Mic, Square, Upload, Trash2, Pencil, Volume2, ListChecks, BookHeart, Users } from 'lucide-react'
import { useT } from '../../i18n'
import { api, compressImage, uploadDataUrl } from '../../lib/api'
import { startRecording, type Recorder } from '../../lib/voice'
import { useFamily, useMemories, useRoutines } from '../../lib/hooks'
import { Button, Card, Sheet, Field, Segmented, Confirm, Skeleton, Empty, Badge, useToast, cx } from '../../components/ui'
import { Avatar, Photo } from '../../components/People'
import { RELATIONS } from '../auth/Auth'
import type { Member, Memory, Routine } from '../../lib/types'

export function FamilyAdmin() {
  const { t } = useT()
  const [tab, setTab] = useState<'members' | 'memories' | 'routines'>('members')
  const [edit, setEdit] = useState<any>(null)
  const fam = useFamily()
  const mem = useMemories()
  const rts = useRoutines()
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-[1.9rem] font-semibold">{t('cg.family')}</h1>
        <Button icon={Plus} onClick={() => setEdit('new')}>
          {tab === 'members' ? t('fm.newMember') : tab === 'memories' ? t('fm.newMemory') : t('fm.newRoutine')}
        </Button>
      </div>
      <Segmented value={tab} onChange={setTab} options={[{ value: 'members', label: t('fm.members') }, { value: 'memories', label: t('fm.memories') }, { value: 'routines', label: t('fm.routines') }]} />

      {tab === 'members' && (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {fam.isLoading && [0, 1, 2].map((i) => <Skeleton key={i} className="h-40" />)}
          {fam.data && !fam.data.members.length && <Empty icon={Users} title={t('family.empty')} />}
          {fam.data?.members.map((m) => (
            <Card key={m.id} onClick={() => setEdit(m)} className="p-4 flex gap-3">
              <Avatar src={m.photo} name={m.name} size={72} />
              <div className="flex-1 min-w-0">
                <div className="font-extrabold text-lg">{m.name}</div>
                <div className="text-sm text-muted font-bold">{t(`rel.${m.relation}`)}</div>
                <div className="text-sm text-ink-2 line-clamp-2 mt-1">{m.description}</div>
                <div className="flex gap-1.5 mt-2 flex-wrap">
                  {(m.voiceUrl || m.voiceNote) && <Badge tone="peach"><Volume2 size={12} /> {t('fm.voice')}</Badge>}
                  {m.phone && <Badge tone="mint">{m.phone}</Badge>}
                </div>
              </div>
              <Pencil size={18} className="text-muted" />
            </Card>
          ))}
        </div>
      )}
      {tab === 'memories' && (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {mem.data && !mem.data.memories.length && <Empty icon={BookHeart} title={t('family.noMemories')} />}
          {mem.data?.memories.map((m) => (
            <Card key={m.id} onClick={() => setEdit(m)} className="overflow-hidden">
              <Photo src={m.photo} className="aspect-[16/9] w-full" />
              <div className="p-3">
                <div className="text-xs font-black text-primary uppercase">{m.dateLabel}</div>
                <div className="font-extrabold">{m.title}</div>
                <div className="text-sm text-ink-2 line-clamp-2">{m.description}</div>
              </div>
            </Card>
          ))}
        </div>
      )}
      {tab === 'routines' && (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {rts.data && !rts.data.routines.length && <Empty icon={ListChecks} title={t('routine.empty')} />}
          {rts.data?.routines.map((r) => (
            <Card key={r.id} onClick={() => setEdit(r)} className="p-4">
              <div className="font-extrabold text-lg">{r.title}</div>
              <ol className="mt-2 text-sm text-ink-2 list-decimal pl-5 space-y-0.5">
                {r.steps.map((s) => <li key={s.id}>{s.text}</li>)}
              </ol>
            </Card>
          ))}
        </div>
      )}

      {tab === 'members' && <MemberForm open={!!edit} member={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
      {tab === 'memories' && <MemoryForm open={!!edit} memory={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
      {tab === 'routines' && <RoutineForm open={!!edit} routine={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </div>
  )
}

function PhotoInput({ value, onChange, round }: { value: string | null; onChange: (fileId: string, url: string) => void; round?: boolean }) {
  const { t } = useT()
  const ref = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<string | null>(value)
  const [busy, setBusy] = useState(false)
  useEffect(() => setPreview(value), [value])
  return (
    <div className="flex items-center gap-3">
      {round ? <Avatar src={preview} size={80} /> : <Photo src={preview} className="w-32 aspect-[16/10] rounded-xl" />}
      <Button variant="soft" icon={Upload} loading={busy} onClick={() => ref.current?.click()}>{t('fm.uploadPhoto')}</Button>
      <input
        ref={ref}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0]
          if (!f) return
          setBusy(true)
          try {
            const data = await compressImage(f, 1024)
            const r = await uploadDataUrl(data)
            setPreview(data)
            onChange(r.id, r.url)
          } finally {
            setBusy(false)
          }
        }}
      />
    </div>
  )
}

function VoiceRecorder({ has, onDone }: { has: boolean; onDone: (fileId: string) => void }) {
  const { t } = useT()
  const toast = useToast()
  const rec = useRef<Recorder | null>(null)
  const [state, setState] = useState<'idle' | 'rec' | 'busy' | 'done'>(has ? 'done' : 'idle')
  async function toggle() {
    if (state === 'rec') {
      setState('busy')
      const r = await rec.current!.stop()
      const up = await uploadDataUrl(r.dataUrl)
      onDone(up.id)
      setState('done')
      return
    }
    try {
      rec.current = await startRecording()
      setState('rec')
    } catch {
      toast({ title: t('assistant.micDenied'), tone: 'rose' })
    }
  }
  return (
    <Button variant={state === 'rec' ? 'danger' : 'soft'} icon={state === 'rec' ? Square : Mic} loading={state === 'busy'} onClick={toggle}>
      {state === 'rec' ? t('fm.recording') : state === 'done' ? `${t('fm.recorded')} · ${t('fm.replace')}` : t('fm.record')}
    </Button>
  )
}

export function MemberForm({ open, onClose, member }: { open: boolean; onClose: () => void; member?: Member | null }) {
  const { t } = useT()
  const qc = useQueryClient()
  const toast = useToast()
  const blank = { name: '', relation: 'daughter', description: '', importantInfo: '', phone: '', photo: null as string | null, voiceFile: undefined as string | undefined, voiceNote: '' }
  const [f, setF] = useState(blank)
  const [preview, setPreview] = useState<string | null>(null)
  const [del, setDel] = useState(false)
  useEffect(() => {
    if (open) {
      setF(member ? { ...blank, name: member.name, relation: member.relation, description: member.description || '', importantInfo: member.importantInfo || '', phone: member.phone || '', photo: null, voiceNote: member.voiceNote || '' } : blank)
      setPreview(member?.photo || null)
    }
  }, [open, member?.id])
  const up = (k: string, v: any) => setF((x) => ({ ...x, [k]: v }))
  const save = useMutation({
    mutationFn: () => {
      const body: any = { ...f }
      if (!f.photo) delete body.photo
      if (f.voiceFile === undefined) delete body.voiceFile
      return member ? api(`/family/${member.id}`, { method: 'PATCH', body }) : api('/family', { body })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['family'] })
      qc.invalidateQueries({ queryKey: ['member'] })
      toast({ title: t('common.saved'), tone: 'mint' })
      onClose()
    },
    onError: (e: any) => toast({ title: t(`errors.${e.code}`), tone: 'rose' }),
  })
  return (
    <Sheet open={open} onClose={onClose} title={member ? t('fm.editMember') : t('fm.newMember')}>
      <div className="flex flex-col gap-4">
        <PhotoInput round value={preview} onChange={(id, url) => { up('photo', id); setPreview(url) }} />
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('fm.name')}>
            <input className="field" value={f.name} onChange={(e) => up('name', e.target.value)} />
          </Field>
          <Field label={t('fm.relation')}>
            <select className="field" value={f.relation} onChange={(e) => up('relation', e.target.value)}>
              {RELATIONS.map((r) => <option key={r} value={r}>{t(`rel.${r}`)}</option>)}
            </select>
          </Field>
        </div>
        <Field label={t('fm.description')}>
          <textarea className="field min-h-20" value={f.description} onChange={(e) => up('description', e.target.value)} />
        </Field>
        <Field label={t('fm.important')}>
          <input className="field" value={f.importantInfo} onChange={(e) => up('importantInfo', e.target.value)} />
        </Field>
        <Field label={t('fm.phone')}>
          <input className="field" type="tel" value={f.phone} onChange={(e) => up('phone', e.target.value)} />
        </Field>
        <div className="card p-4 flex flex-col gap-3 bg-peach-soft/40">
          <div className="font-extrabold">{t('fm.voice')}</div>
          <VoiceRecorder has={!!member?.voiceUrl} onDone={(id) => up('voiceFile', id)} />
          <Field label={t('fm.voiceText')}>
            <textarea className="field min-h-16" value={f.voiceNote} onChange={(e) => up('voiceNote', e.target.value)} />
          </Field>
        </div>
        <div className="flex gap-2">
          {member && <Button variant="outline" icon={Trash2} className="text-rose" onClick={() => setDel(true)}>{t('common.delete')}</Button>}
          <Button full size="lg" loading={save.isPending} disabled={!f.name} onClick={() => save.mutate()}>{t('common.save')}</Button>
        </div>
      </div>
      <Confirm open={del} danger title={t('common.delete')} body={t('fm.deleteConfirm')} confirmLabel={t('common.delete')} onClose={() => setDel(false)} onConfirm={async () => { await api(`/family/${member!.id}`, { method: 'DELETE' }); qc.invalidateQueries({ queryKey: ['family'] }); setDel(false); onClose() }} />
    </Sheet>
  )
}

function MemoryForm({ open, onClose, memory }: { open: boolean; onClose: () => void; memory?: Memory | null }) {
  const { t } = useT()
  const qc = useQueryClient()
  const fam = useFamily()
  const blank = { title: '', description: '', dateLabel: '', dateSort: '', photo: null as string | null, participants: [] as string[] }
  const [f, setF] = useState(blank)
  const [preview, setPreview] = useState<string | null>(null)
  useEffect(() => {
    if (open) {
      setF(memory ? { title: memory.title, description: memory.description || '', dateLabel: memory.dateLabel || '', dateSort: memory.dateSort || '', photo: null, participants: memory.participants } : blank)
      setPreview(memory?.photo || null)
    }
  }, [open, memory?.id])
  const up = (k: string, v: any) => setF((x) => ({ ...x, [k]: v }))
  const save = useMutation({
    mutationFn: () => {
      const body: any = { ...f }
      if (!f.photo) delete body.photo
      return memory ? api(`/memories/${memory.id}`, { method: 'PATCH', body }) : api('/memories', { body })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['memories'] })
      onClose()
    },
  })
  return (
    <Sheet open={open} onClose={onClose} title={memory ? t('common.edit') : t('fm.newMemory')}>
      <div className="flex flex-col gap-4">
        <PhotoInput value={preview} onChange={(id, url) => { up('photo', id); setPreview(url) }} />
        <Field label={t('fm.memTitle')}>
          <input className="field" value={f.title} onChange={(e) => up('title', e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('fm.memWhen')}>
            <input className="field" value={f.dateLabel} onChange={(e) => up('dateLabel', e.target.value)} />
          </Field>
          <Field label={t('fm.memSortDate')}>
            <input type="date" className="field" value={f.dateSort} onChange={(e) => up('dateSort', e.target.value)} />
          </Field>
        </div>
        <Field label={t('fm.memDesc')}>
          <textarea className="field min-h-24" value={f.description} onChange={(e) => up('description', e.target.value)} />
        </Field>
        <div>
          <div className="text-sm font-bold text-ink-2 mb-1.5">{t('fm.memPeople')}</div>
          <div className="flex flex-wrap gap-2">
            {fam.data?.members.map((m) => (
              <button key={m.id} onClick={() => up('participants', f.participants.includes(m.id) ? f.participants.filter((x) => x !== m.id) : [...f.participants, m.id])} className={cx('flex items-center gap-1.5 pr-3 rounded-full hairline font-bold text-sm', f.participants.includes(m.id) && '!border-primary bg-primary-soft')}>
                <Avatar src={m.photo} name={m.name} size={32} /> {m.name}
              </button>
            ))}
          </div>
        </div>
        <div className="flex gap-2">
          {memory && <Button variant="outline" icon={Trash2} className="text-rose" onClick={async () => { await api(`/memories/${memory.id}`, { method: 'DELETE' }); qc.invalidateQueries({ queryKey: ['memories'] }); onClose() }}>{t('common.delete')}</Button>}
          <Button full size="lg" loading={save.isPending} disabled={!f.title} onClick={() => save.mutate()}>{t('common.save')}</Button>
        </div>
      </div>
    </Sheet>
  )
}

function RoutineForm({ open, onClose, routine }: { open: boolean; onClose: () => void; routine?: Routine | null }) {
  const { t } = useT()
  const qc = useQueryClient()
  const [title, setTitle] = useState('')
  const [steps, setSteps] = useState('')
  useEffect(() => {
    if (open) {
      setTitle(routine?.title || '')
      setSteps(routine?.steps.map((s) => s.text).join('\n') || '')
    }
  }, [open, routine?.id])
  const save = useMutation({
    mutationFn: () => {
      const body = { title, steps: steps.split('\n').map((s) => s.trim()).filter(Boolean) }
      return routine ? api(`/routines/${routine.id}`, { method: 'PATCH', body }) : api('/routines', { body })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['routines'] })
      onClose()
    },
  })
  return (
    <Sheet open={open} onClose={onClose} title={routine ? t('common.edit') : t('fm.newRoutine')}>
      <div className="flex flex-col gap-4">
        <Field label={t('task.title')}>
          <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label={t('fm.steps')} hint={t('fm.routineNote')}>
          <textarea className="field min-h-40" value={steps} onChange={(e) => setSteps(e.target.value)} />
        </Field>
        <div className="flex gap-2">
          {routine && <Button variant="outline" icon={Trash2} className="text-rose" onClick={async () => { await api(`/routines/${routine.id}`, { method: 'DELETE' }); qc.invalidateQueries({ queryKey: ['routines'] }); onClose() }}>{t('common.delete')}</Button>}
          <Button full size="lg" loading={save.isPending} disabled={!title || !steps.trim()} onClick={() => save.mutate()}>{t('common.save')}</Button>
        </div>
      </div>
    </Sheet>
  )
}
