import { useEffect, useRef, useState } from 'react'
import { Mic, Square, Upload, X } from 'lucide-react'
import { useT } from '../i18n'
import { compressImage, uploadDataUrl } from '../lib/api'
import { startRecording, stopSpeaking, type Recorder } from '../lib/voice'
import { Avatar, Photo } from './People'
import { Button, useToast } from './ui'

export function PhotoInput({ value, onChange, onBusy, onRemove, round }: {
  value: string | null
  onChange: (fileId: string, url: string) => void
  onBusy?: (busy: boolean) => void
  onRemove?: () => void
  round?: boolean
}) {
  const { t } = useT()
  const toast = useToast()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  return (
    <div className="flex flex-wrap items-center gap-3">
      {value && (round ? <Avatar src={value} size={80} /> : <Photo src={value} className="w-32 aspect-[16/10] rounded-xl" />)}
      <Button variant="soft" icon={Upload} loading={busy} onClick={() => input.current?.click()}>{t('fm.uploadPhoto')}</Button>
      {value && onRemove && <Button size="sm" variant="ghost" icon={X} disabled={busy} onClick={onRemove}>{t('common.delete')}</Button>}
      <input ref={input} type="file" accept="image/*" hidden onChange={async (e) => {
        const f = e.target.files?.[0]
        e.target.value = ''
        if (!f) return
        setBusy(true)
        onBusy?.(true)
        try {
          const data = await compressImage(f, 1280)
          const saved = await uploadDataUrl(data)
          onChange(saved.id, saved.url)
        } catch {
          toast({ title: t('common.errorTitle'), tone: 'rose' })
        } finally {
          setBusy(false)
          onBusy?.(false)
        }
      }} />
    </div>
  )
}

export function VoiceRecorder({ value, onChange, onBusy, onRemove }: {
  value?: string | null
  onChange: (fileId: string, url: string) => void
  onBusy?: (busy: boolean) => void
  onRemove?: () => void
}) {
  const { t } = useT()
  const toast = useToast()
  const recording = useRef<Recorder | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const generation = useRef(0)
  const [state, setState] = useState<'idle' | 'starting' | 'recording' | 'uploading'>('idle')

  useEffect(() => () => {
    generation.current++
    window.clearTimeout(timer.current)
    recording.current?.cancel()
    recording.current = null
  }, [])

  async function finish() {
    const rec = recording.current
    if (!rec) return
    const own = generation.current
    recording.current = null
    window.clearTimeout(timer.current)
    setState('uploading')
    try {
      const result = await rec.stop()
      if (result.ms < 500) return
      const saved = await uploadDataUrl(result.dataUrl)
      if (generation.current === own) onChange(saved.id, saved.url)
    } catch {
      if (generation.current === own) toast({ title: t('common.errorTitle'), tone: 'rose' })
    } finally {
      if (generation.current === own) {
        setState('idle')
        onBusy?.(false)
      }
    }
  }

  async function begin() {
    const own = generation.current
    stopSpeaking()
    setState('starting')
    onBusy?.(true)
    try {
      const rec = await startRecording()
      if (generation.current !== own) {
        rec.cancel()
        return
      }
      recording.current = rec
      timer.current = window.setTimeout(() => { void finish() }, 45_000)
      setState('recording')
    } catch {
      if (generation.current === own) {
        toast({ title: t('assistant.micDenied'), tone: 'rose' })
        setState('idle')
        onBusy?.(false)
      }
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {value && <audio className="w-full" src={value} controls preload="metadata" aria-label={t('fm.voice')} onPlay={() => stopSpeaking()} />}
      <div className="flex flex-wrap gap-2">
        <Button variant={state === 'recording' ? 'danger' : 'soft'} icon={state === 'recording' ? Square : Mic}
          loading={state === 'starting' || state === 'uploading'} onClick={state === 'recording' ? finish : begin}>
          {state === 'recording' ? t('fm.recording') : value ? t('fm.replace') : t('fm.record')}
        </Button>
        {value && onRemove && <Button variant="ghost" disabled={state !== 'idle'} onClick={onRemove}>{t('common.delete')}</Button>}
      </div>
    </div>
  )
}
