import { useEffect, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Mail } from 'lucide-react'
import { useT } from '../i18n'
import { api } from '../lib/api'
import { Button, Field, Sheet, useToast } from './ui'
import { VoiceRecorder } from './MediaInput'

export function FamilyNoteForm({ open, onClose, voiceOnly = false }: { open: boolean; onClose: () => void; voiceOnly?: boolean }) {
  const { t } = useT()
  const toast = useToast()
  const [text, setText] = useState('')
  const [clip, setClip] = useState<{ id: string; url: string } | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!open) {
      setText('')
      setClip(null)
      setBusy(false)
    }
  }, [open])
  const send = useMutation({
    mutationFn: () => api('/notes', { body: { text, voiceFile: clip?.id } }),
    onSuccess: () => {
      toast({ title: t('interaction.messageSent'), tone: 'mint' })
      onClose()
    },
    onError: () => toast({ title: t('common.errorTitle'), tone: 'rose' }),
  })

  return (
    <Sheet open={open} onClose={onClose} title={t(voiceOnly ? 'interaction.recordMessage' : 'notes.title')}>
      <div className="flex flex-col gap-4">
        {!voiceOnly && <Field label={t('notes.title')} hint={t('notes.hint')}>
          <textarea className="field min-h-28" value={text} onChange={(e) => setText(e.target.value)} placeholder={t('notes.placeholder')} maxLength={280} />
        </Field>}
        <VoiceRecorder value={clip?.url} onBusy={setBusy} onChange={(id, url) => setClip({ id, url })} onRemove={() => setClip(null)} />
        <Button full size="lg" icon={Mail} loading={send.isPending} disabled={busy || (!text.trim() && !clip)} onClick={() => send.mutate()}>
          {t('common.send')}
        </Button>
      </div>
    </Sheet>
  )
}
