import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { Activity, DoorOpen, Plug, Watch, LifeBuoy, Speaker, Camera, Flame, BedDouble, Droplets, Plus, ShieldCheck, Zap, Check, Link2, Copy, Cpu } from 'lucide-react'
import { useT } from '../../i18n'
import { useAuth } from '../../lib/auth'
import { api } from '../../lib/api'
import { relTime } from '../../lib/format'
import { Button, Card, IconBubble, Toggle, Badge, Sheet, Field, Skeleton, Empty, useToast, cx } from '../../components/ui'
import { H2 } from './Overview'

const KIND_ICON: Record<string, [any, any]> = {
  motion: [Activity, 'mint'], door: [DoorOpen, 'sun'], smart_plug: [Plug, 'peach'], watch: [Watch, 'lavender'], help_button: [LifeBuoy, 'rose'], speaker: [Speaker, 'sky'], camera: [Camera, 'neutral'], smoke: [Flame, 'rose'], bed: [BedDouble, 'lavender'], water_leak: [Droplets, 'sky'],
}

export function SmartHome() {
  const { t, lang } = useT()
  const { user } = useAuth()
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['smarthome'], queryFn: () => api('/iot') })
  const [add, setAdd] = useState(false)
  const [kind, setKind] = useState('motion')
  const [name, setName] = useState('')
  const [token, setToken] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const d = q.data
  const refresh = () => qc.invalidateQueries({ queryKey: ['smarthome'] })
  async function create(simulated: boolean) {
    const r = await api('/iot/devices', { body: { kind, name: name || t(`sh.kinds.${kind}`), simulated } })
    setToken(r.ingestToken)
    if (simulated) setAdd(false)
    refresh()
  }
  async function simulate(type: string, deviceId?: string) {
    setBusy(type)
    try {
      const r = await api('/iot/simulate', { body: { type, deviceId } })
      toast({ title: `${t('common.simulated')}: ${t(`sh.events.${type}`)}`, body: r.alerted ? t('sh.notify') + ' ✓' : undefined, tone: 'sun' })
      refresh()
    } finally {
      setBusy(null)
    }
  }
  const simDevices = (d?.devices || []).filter((x: any) => x.simulated)
  const sims: [string, string][] = [
    ['motion_detected', 'motion'], ['door_opened', 'door'], ['help_pressed', 'help_button'], ['possible_fall', 'watch'], ['plug_left_on', 'smart_plug'], ['unusual_inactivity', 'motion'], ['watch_steps', 'watch'],
  ]
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[1.9rem] font-semibold">{t('sh.title')}</h1>
          <p className="text-muted">{t('sh.subtitle')}</p>
        </div>
        <Button icon={Plus} onClick={() => { setAdd(true); setToken(null) }}>{t('sh.addDevice')}</Button>
      </div>

      <section>
        <H2>{t('sh.devices')}</H2>
        {q.isLoading && <Skeleton className="h-40" />}
        {d && !d.devices.length && <Card><Empty icon={Cpu} title={t('sh.noDevices')} /></Card>}
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {d?.devices.map((dev: any, i: number) => {
            const [Icon, tone] = KIND_ICON[dev.kind] || [Cpu, 'neutral']
            return (
              <motion.div key={dev.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }} className="card p-4">
                <div className="flex items-start gap-3">
                  <IconBubble icon={Icon} tone={tone} size={52} />
                  <div className="flex-1 min-w-0">
                    <div className="font-extrabold truncate">{dev.name}</div>
                    <div className="text-sm text-muted">{dev.room || t(`sh.kinds.${dev.kind}`)}</div>
                    <div className="flex gap-1.5 mt-1.5 flex-wrap">
                      {dev.simulated ? <Badge tone="sun">{t('sh.simulatedBadge')}</Badge> : dev.status === 'connected' ? <Badge tone="mint">{t('sh.connected')}</Badge> : <Badge tone="neutral">{t('sh.notConnected')}</Badge>}
                    </div>
                  </div>
                </div>
                <div className="text-xs text-muted mt-3">{t('sh.lastActivity')}: {dev.lastEventAt ? relTime(dev.lastEventAt, lang) : '—'}</div>
                <Toggle checked={dev.notify} onChange={async (v) => { await api(`/iot/devices/${dev.id}`, { method: 'PATCH', body: { notify: v } }); refresh() }} label={<span className="text-sm">{t('sh.notify')}</span>} />
              </motion.div>
            )
          })}
        </div>
      </section>

      <div className="grid lg:grid-cols-[1.3fr_1fr] gap-6">
        <section>
          <H2>{t('sh.log')}</H2>
          <Card className="p-2 max-h-[520px] overflow-y-auto">
            {d && !d.events.length && <div className="p-6 text-center text-muted">{t('sh.noEvents')}</div>}
            {d?.events.map((e: any) => {
              const [Icon, tone] = KIND_ICON[e.kind] || [Cpu, 'neutral']
              return (
                <div key={e.id} className={cx('flex items-center gap-3 px-3 py-2.5 border-b border-line last:border-0', e.severity === 'attention' && 'bg-peach-soft/40 rounded-xl')}>
                  <IconBubble icon={Icon} tone={tone} size={36} />
                  <div className="flex-1 min-w-0">
                    <div className="font-bold text-[0.95rem]">
                      {t(`sh.events.${e.type}`)} {e.simulated && <Badge tone="sun" className="ml-1">{t('sh.simulatedBadge')}</Badge>}
                    </div>
                    <div className="text-xs text-muted">{e.deviceName || '—'} · {relTime(e.createdAt, lang)}</div>
                  </div>
                  {e.severity === 'attention' && (e.reviewedBy ? <Badge tone="mint"><Check size={12} />{t('sh.reviewed')}</Badge> : <Button size="sm" variant="soft" onClick={async () => { await api(`/iot/events/${e.id}/review`, { body: {} }); refresh() }}>{t('sh.review')}</Button>)}
                </div>
              )
            })}
          </Card>
          <p className="text-xs text-muted mt-2">{t('sh.signalNote')}</p>
        </section>

        <div className="flex flex-col gap-6">
          {user!.isDemo && (
            <Card className="p-5 border-dashed !border-[#e0b24a] bg-sun-soft/40">
              <H2><span className="inline-flex items-center gap-2"><Zap size={18} className="text-[#986c07]" /> {t('sh.simulator')}</span></H2>
              <p className="text-sm text-ink-2 mb-3">{t('sh.simulatorNote')}</p>
              <div className="grid grid-cols-2 gap-2">
                {sims.map(([type, k]) => (
                  <Button key={type} size="sm" variant="surface" loading={busy === type} onClick={() => simulate(type, simDevices.find((x: any) => x.kind === k)?.id)} className="justify-start text-left">
                    {t(`sh.events.${type}`)}
                  </Button>
                ))}
              </div>
            </Card>
          )}
          <Card className="p-5">
            <H2>{t('sh.integrations')}</H2>
            <div className="flex flex-col gap-2">
              {d?.integrations.map((i: any) => (
                <div key={i.id} className="flex items-center gap-3 rounded-2xl p-3 bg-surface-2 hairline">
                  <IconBubble icon={Link2} tone={i.status === 'available' ? 'mint' : 'neutral'} size={38} />
                  <div className="flex-1 min-w-0">
                    <div className="font-extrabold">{t(`sh.integ.${i.id}`)}</div>
                    <div className="text-xs text-muted truncate">{i.protocol}</div>
                  </div>
                  <Badge tone={i.status === 'available' ? 'mint' : i.status === 'planned' ? 'sky' : 'neutral'}>{t(`sh.${i.status}`)}</Badge>
                </div>
              ))}
            </div>
          </Card>
          <Card className="p-5">
            <H2><span className="inline-flex items-center gap-2"><ShieldCheck size={18} className="text-primary" /> {t('sh.privacy')}</span></H2>
            <p className="text-ink-2">{t('sh.privacyBody')}</p>
          </Card>
        </div>
      </div>

      <Sheet open={add} onClose={() => setAdd(false)} title={t('sh.addDevice')}>
        {token ? (
          <div className="flex flex-col gap-3">
            <div className="font-extrabold">{t('sh.token')}</div>
            <code className="block p-3 rounded-xl bg-bg-2 break-all text-sm">{token}</code>
            <p className="text-sm text-muted">{t('sh.tokenNote')}</p>
            <code className="block p-3 rounded-xl bg-bg-2 break-all text-xs">POST {location.origin}/api/iot/ingest{'\n'}Authorization: Bearer &lt;token&gt;{'\n'}{'{"type":"motion_detected"}'}</code>
            <Button icon={Copy} variant="soft" onClick={() => { navigator.clipboard?.writeText(token); toast({ title: t('common.copied') }) }}>{t('common.copy')}</Button>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-3 gap-2">
              {Object.keys(KIND_ICON).map((k) => {
                const [Icon, tone] = KIND_ICON[k]
                return (
                  <button key={k} onClick={() => setKind(k)} className={cx('rounded-2xl p-2.5 flex flex-col items-center gap-1 hairline text-xs font-bold text-center', kind === k && '!border-primary bg-primary-soft')}>
                    <IconBubble icon={Icon} tone={tone} size={36} /> {t(`sh.kinds.${k}`)}
                  </button>
                )
              })}
            </div>
            <Field label={t('fm.name')}>
              <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder={t(`sh.kinds.${kind}`)} />
            </Field>
            <Button size="lg" onClick={() => create(false)}>{t('sh.addDevice')} (webhook)</Button>
            {user!.isDemo && <Button variant="soft" onClick={() => create(true)}>{t('sh.addSimulated')}</Button>}
          </div>
        )}
      </Sheet>
    </div>
  )
}
