import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { BellRing } from 'lucide-react'
import { useT } from '../i18n'
import { api } from '../lib/api'
import { Photo } from './People'
import { Button, Card, DemoBadge, ErrorState, Sheet, Skeleton, useToast } from './ui'

type Preview = { title: string; body: string; image: string | null; actions: { action: string; title: string }[] }

export function DemoReminder() {
  const { t, lang } = useT()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const preview = useQuery({
    queryKey: ['demo-reminder-preview', lang],
    queryFn: () => api<Preview>('/demo/reminder-preview'),
    enabled: open,
  })
  const send = useMutation({
    mutationFn: () => api<{ occurrenceId: string; inApp: boolean; push: number }>('/demo/reminder-preview', { body: {} }),
    onSuccess: (result) => {
      if (!result.inApp) {
        toast({ title: t('common.errorTitle'), tone: 'rose' })
        return
      }
      toast({ title: t('interaction.demoDelivered', { count: result.push }), tone: 'mint' })
      setOpen(false)
    },
    onError: () => toast({ title: t('common.errorTitle'), tone: 'rose' }),
  })
  return (
    <>
      <Button variant="soft" icon={BellRing} onClick={() => setOpen(true)}>{t('interaction.demoReminder')}</Button>
      <Sheet open={open} onClose={() => setOpen(false)} title={t('interaction.demoPreview')}>
        {preview.isLoading && <Skeleton className="h-44" />}
        {preview.isError && <ErrorState error={preview.error} onRetry={() => preview.refetch()} />}
        {preview.data && <>
          <Card className="space-y-3 overflow-hidden p-4">
            <div className="flex items-center gap-2"><BellRing size={20} className="text-primary" /><strong className="flex-1">{preview.data.title}</strong><DemoBadge /></div>
            <p>{preview.data.body}</p>
            {preview.data.image && <Photo src={preview.data.image} className="aspect-[16/9] w-full rounded-xl" alt={preview.data.title} />}
            <div className="flex flex-wrap gap-2">
              {preview.data.actions.map((a) => <span key={a.action} className="rounded-full bg-primary-soft px-3 py-1 text-sm font-bold">{a.title}</span>)}
            </div>
          </Card>
          <p className="my-3 text-sm text-ink-2">{t('interaction.demoPreviewHelp')}</p>
          <Button size="lg" full icon={BellRing} loading={send.isPending} onClick={() => send.mutate()}>{t('interaction.demoSend')}</Button>
        </>}
      </Sheet>
    </>
  )
}
