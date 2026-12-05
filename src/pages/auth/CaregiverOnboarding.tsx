import { motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ShieldCheck, Link2, Loader2 } from 'lucide-react'
import { AuthShell } from './Auth'
import { Button, IconBubble } from '../../components/ui'
import { Mascot } from '../../components/Mascot'
import { useT } from '../../i18n'
import { api, session } from '../../lib/api'

export function CodeConnect({ initial = '', onConnected }: { initial?: string; onConnected: (personId: string) => void }) {
  const { t } = useT()
  const [code, setCode] = useState(initial.toUpperCase())
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<string | null>(null)
  const auto = useRef(false)
  const conns = useQuery({ queryKey: ['connections'], queryFn: () => api('/connections'), refetchInterval: pending ? 3000 : false })
  useEffect(() => {
    if (!pending) return
    const c = conns.data?.connections?.find((x: any) => x.id === pending)
    if (c?.status === 'active') {
      session.personId = c.other.id
      onConnected(c.other.id)
    }
  }, [conns.data, pending, onConnected])
  async function submit() {
    setBusy(true)
    setErr(null)
    try {
      const r = await api('/connections/join', { body: { code } })
      if (r.status === 'active') {
        const list = await api('/connections')
        const c = list.connections.find((x: any) => x.id === r.connectionId)
        session.personId = c?.other.id || null
        onConnected(c?.other.id)
      } else setPending(r.connectionId)
    } catch (e: any) {
      setErr(e.code)
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    if (initial && initial.length >= 6 && !auto.current) {
      auto.current = true
      submit()
    }
  }, [initial])

  if (pending) {
    const c = conns.data?.connections?.find((x: any) => x.id === pending)
    return (
      <div className="card p-6 flex flex-col items-center text-center gap-3">
        <Mascot state="thinking" size={120} />
        <div className="text-xl font-extrabold">{t('onb.waiting', { name: c?.other.name || '…' })}</div>
        <p className="text-muted">{t('onb.waitingBody')}</p>
        <Loader2 className="animate-spin text-primary" />
      </div>
    )
  }
  return (
    <div className="card p-6 flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <IconBubble icon={Link2} tone="lavender" />
        <div>
          <div className="text-xl font-extrabold">{t('onb.cgConnect')}</div>
          <p className="text-ink-2 mt-1">{t('onb.cgConnectBody')}</p>
        </div>
      </div>
      <input
        className="field !text-3xl !min-h-20 text-center tracking-[0.4em] font-black uppercase"
        value={code}
        maxLength={6}
        inputMode="text"
        autoCapitalize="characters"
        placeholder="••••••"
        aria-label={t('onb.code')}
        onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
      />
      {err && <div className="text-rose font-bold" role="alert">{t(`errors.${err}`)}</div>}
      <Button size="lg" full loading={busy} disabled={code.length < 6} onClick={submit}>
        {t('onb.connect')}
      </Button>
      <div className="flex items-center gap-2 text-sm text-muted">
        <ShieldCheck size={16} /> {t('onb.waitingBody')}
      </div>
    </div>
  )
}

export default function CaregiverOnboarding() {
  const nav = useNavigate()
  const [sp] = useSearchParams()
  const { t } = useT()
  return (
    <AuthShell back={() => nav('/c/overview')}>
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="mt-4 flex flex-col gap-4">
        <CodeConnect initial={sp.get('code') || ''} onConnected={() => nav('/c/overview', { replace: true })} />
        <Button variant="ghost" onClick={() => nav('/c/overview')}>
          {t('common.skip')}
        </Button>
      </motion.div>
    </AuthShell>
  )
}
