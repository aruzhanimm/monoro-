import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import QRCode from 'qrcode'
import { UserPlus, LogOut, Trash2, Bell, ShieldCheck, Sparkles, Type, Palette, Volume2, Smile, LayoutGrid, Lightbulb, Users, Check, X } from 'lucide-react'
import { useT } from '../../i18n'
import { useAuth } from '../../lib/auth'
import { api } from '../../lib/api'
import { fmtTime } from '../../lib/format'
import { useConnections } from '../../lib/hooks'
import { Button, Card, Toggle, Field, Sheet, Confirm, LangSwitch, IconBubble, Segmented, cx, useToast, Badge } from '../../components/ui'
import { Avatar, Companion } from '../../components/People'
import { Mascot } from '../../components/Mascot'
import { PushSetup } from '../../components/PushSetup'
import { ThemePicker, ModeCard } from '../auth/PersonOnboarding'
import { PageHeader } from './parts'
import type { Mode, Prefs } from '../../lib/types'

function Section({ icon, title, tone = 'primary', children }: { icon: any; title: string; tone?: any; children: React.ReactNode }) {
  return (
    <Card className="p-5">
      <div className="flex items-center gap-3 mb-3">
        <IconBubble icon={icon} tone={tone} size={40} />
        <div className="text-lg font-extrabold">{title}</div>
      </div>
      {children}
    </Card>
  )
}

export function Profile() {
  const { t, lang } = useT()
  const { user, updateMe, logout } = useAuth()
  const nav = useNavigate()
  const [sp] = useSearchParams()
  const toast = useToast()
  const p = user!.prefs
  const [inviteOpen, setInviteOpen] = useState(sp.get('invite') === '1')
  const [modeConfirm, setModeConfirm] = useState<Mode | null>(null)
  const [del, setDel] = useState(false)
  const [pw, setPw] = useState('')
  const [address, setAddress] = useState(user!.profile?.preferredAddress || '')
  const set = (patch: Partial<Prefs>) => updateMe({ prefs: patch }).catch((e) => toast({ title: t(`errors.${e.code}`), tone: 'rose' }))

  return (
    <div className="max-w-xl mx-auto px-4 pt-safe pb-8 flex flex-col gap-4">
      <PageHeader title={t('profile.title')} right={<LangSwitch compact onChange={(l) => updateMe({ language: l })} />} />
      <Card className="p-5 flex items-center gap-4">
        <Avatar src={user!.photo} name={user!.name} size={72} />
        <div className="flex-1">
          <div className="text-xl font-extrabold">{user!.name}</div>
          <div className="text-muted">{user!.email}</div>
          {user!.isDemo && <Badge tone="sun" className="mt-1">{t('common.demo')}</Badge>}
        </div>
      </Card>

      <FamilyAccess onInvite={() => setInviteOpen(true)} />
      <Suggestions />

      <Section icon={Type} title={t('profile.textSize')}>
        <Segmented
          value={p.textScale}
          onChange={(v) => set({ textScale: v })}
          options={[1, 1.15, 1.3, 1.5].map((v) => ({ value: v, label: <span style={{ fontSize: `${0.75 + (v - 1) * 1.2}rem` }}>A</span> }))}
        />
        <Toggle checked={p.highContrast} onChange={(v) => set({ highContrast: v })} label={t('profile.contrast')} />
        <Toggle checked={!p.reduceMotion} onChange={(v) => set({ reduceMotion: !v })} label={t('profile.motion')} desc={t('profile.motionDesc')} />
      </Section>

      <Section icon={Palette} title={t('profile.theme')} tone="peach">
        <ThemePicker value={p.theme} onChange={(theme) => set({ theme })} />
      </Section>

      <Section icon={Smile} title={t('profile.companion')} tone="lavender">
        <div className="grid grid-cols-3 gap-2">
          {(['aya', 'arman', 'mascot'] as const).map((c) => (
            <button key={c} onClick={() => set({ companion: c })} className={cx('rounded-2xl p-2 flex flex-col items-center gap-1 hairline', p.companion === c && '!border-primary bg-primary-soft')}>
              {c === 'mascot' ? <Mascot size={70} accessory={p.mascotAccessory} /> : <Companion who={c} size={70} />}
              <span className="font-extrabold text-sm">{t(`companions.${c}`)}</span>
            </button>
          ))}
        </div>
        {p.companion === 'mascot' && (
          <div className="flex flex-col gap-3 mt-4">
            <Field label={t('profile.mascotName')}>
              <input className="field" defaultValue={p.mascotName || ''} placeholder={t('brand.mascot')} onBlur={(e) => set({ mascotName: e.target.value || null })} />
            </Field>
            <div className="font-bold text-sm text-ink-2">{t('profile.mascotColor')}</div>
            <div className="flex gap-2">
              {(['mint', 'lavender', 'peach', 'sky', 'sun'] as const).map((c) => (
                <button key={c} onClick={() => set({ mascotColor: c })} className={cx('w-11 h-11 rounded-full border-4', p.mascotColor === c ? 'border-ink' : 'border-transparent')} style={{ background: { mint: '#7fd1ae', lavender: '#b4a8f0', peach: '#f7b596', sky: '#9ccdf0', sun: '#f7d77c' }[c] }} aria-label={c} />
              ))}
            </div>
            <div className="font-bold text-sm text-ink-2">{t('profile.accessory')}</div>
            <Segmented value={p.mascotAccessory} onChange={(v) => set({ mascotAccessory: v })} options={(['none', 'scarf', 'flower', 'glasses', 'cap'] as const).map((a) => ({ value: a, label: t(`accessories.${a}`) }))} />
          </div>
        )}
      </Section>

      <Section icon={Volume2} title={t('profile.voice')} tone="sky">
        <Toggle checked={p.voiceEnabled} onChange={(v) => set({ voiceEnabled: v })} label={t('profile.voiceOn')} />
        <Field label={t('profile.speed')}>
          <input type="range" min={0.7} max={1.15} step={0.05} value={p.speechRate} onChange={(e) => set({ speechRate: Number(e.target.value) })} className="w-full accent-[var(--primary)] h-10" />
        </Field>
        <Field label={t('profile.volume')}>
          <input type="range" min={0.2} max={1} step={0.1} value={p.volume} onChange={(e) => set({ volume: Number(e.target.value) })} className="w-full accent-[var(--primary)] h-10" />
        </Field>
        <Field label={t('profile.address')} className="mt-2">
          <input className="field" value={address} onChange={(e) => setAddress(e.target.value)} onBlur={() => updateMe({ profile: { preferredAddress: address } })} />
        </Field>
      </Section>

      <Section icon={LayoutGrid} title={t('profile.mode')} tone="mint">
        <div className="flex flex-col gap-2">
          {(['independent', 'assisted', 'supported'] as Mode[]).map((m) => (
            <ModeCard key={m} mode={m} selected={p.mode === m} onClick={() => m !== p.mode && setModeConfirm(m)} />
          ))}
        </div>
        <p className="text-sm text-muted mt-2">{t('modes.notMedical')}</p>
      </Section>

      <Section icon={Bell} title={t('profile.notifications')} tone="sun">
        <PushSetup />
        <Toggle checked={p.privateNotifications} onChange={(v) => set({ privateNotifications: v })} label={t('profile.privateNotif')} />
      </Section>

      <Section icon={ShieldCheck} title={t('profile.privacy')} tone="neutral">
        <Toggle checked={p.adaptiveConsent} onChange={(v) => set({ adaptiveConsent: v })} label={t('profile.adaptive')} desc={t('profile.adaptiveDesc')} />
        <div className="flex flex-col gap-2 mt-3">
          <Button variant="outline" icon={LogOut} onClick={() => { logout(); nav('/welcome', { replace: true }) }}>
            {t('auth.logout')}
          </Button>
          <Button variant="ghost" icon={Trash2} className="text-rose" onClick={() => setDel(true)}>
            {t('profile.deleteAccount')}
          </Button>
        </div>
      </Section>

      <InviteSheet open={inviteOpen} onClose={() => setInviteOpen(false)} />
      <Confirm
        open={!!modeConfirm}
        title={modeConfirm ? t(`modes.${modeConfirm}`) : ''}
        body={t('profile.modeChangeConfirm')}
        confirmLabel={t('common.apply')}
        onClose={() => setModeConfirm(null)}
        onConfirm={async () => {
          await api('/prefs', { method: 'PATCH', body: { patch: { applyPreset: modeConfirm } } })
          await updateMe({})
          setModeConfirm(null)
        }}
      />
      <Confirm
        open={del}
        danger
        title={t('profile.deleteAccount')}
        body={t('profile.deleteConfirm')}
        confirmLabel={t('common.delete')}
        onClose={() => setDel(false)}
        onConfirm={async () => {
          try {
            await api('/auth/me', { method: 'DELETE', body: { password: pw } })
            logout()
            nav('/welcome', { replace: true })
          } catch (e: any) {
            toast({ title: t(`errors.${e.code}`), tone: 'rose' })
          }
        }}
      >
        {!user!.isDemo && <input className="field" type="password" placeholder={t('profile.password')} value={pw} onChange={(e) => setPw(e.target.value)} />}
      </Confirm>
      <div className="text-center text-xs text-muted">ESIM AI · {lang.toUpperCase()} · {t('welcome.notMedical')}</div>
    </div>
  )
}

function FamilyAccess({ onInvite }: { onInvite: () => void }) {
  const { t } = useT()
  const q = useConnections()
  const qc = useQueryClient()
  const [revoke, setRevoke] = useState<any>(null)
  const list = q.data?.connections || []
  const act = async (id: string, a: 'approve' | 'revoke') => {
    await api(`/connections/${id}/${a}`, { body: {} })
    qc.invalidateQueries({ queryKey: ['connections'] })
  }
  return (
    <Card className="p-5">
      <div className="flex items-center gap-3 mb-3">
        <IconBubble icon={Users} tone="lavender" size={40} />
        <div className="text-lg font-extrabold flex-1">{t('profile.family')}</div>
      </div>
      {list.filter((c) => c.status === 'pending').map((c) => (
        <div key={c.id} className="rounded-2xl bg-sun-soft p-3 mb-3 flex items-center gap-3">
          <Avatar src={c.other.photo} name={c.other.name} size={52} />
          <div className="flex-1">
            <div className="font-extrabold">{c.other.name}</div>
            <div className="text-sm font-bold text-[#6b4c05]">{t('profile.pending')} · {t(`rel.${c.relation}`)}</div>
          </div>
          <Button size="sm" icon={Check} onClick={() => act(c.id, 'approve')}>{t('profile.allow')}</Button>
          <button className="w-10 h-10 rounded-xl bg-surface grid place-items-center" onClick={() => act(c.id, 'revoke')} aria-label={t('profile.decline')}><X size={18} /></button>
        </div>
      ))}
      {list.filter((c) => c.status === 'active').map((c) => (
        <div key={c.id} className="flex items-center gap-3 py-2">
          <Avatar src={c.other.photo} name={c.other.name} size={44} />
          <div className="flex-1">
            <div className="font-extrabold">{c.other.name}</div>
            <div className="text-sm text-muted">{t(`rel.${c.relation}`)}</div>
          </div>
          <Button size="sm" variant="ghost" onClick={() => setRevoke(c)}>{t('profile.revoke')}</Button>
        </div>
      ))}
      {!list.length && <p className="text-muted mb-2">{t('profile.noFamily')}</p>}
      <Button full size="lg" icon={UserPlus} className="mt-2" onClick={onInvite}>
        {t('profile.invite')}
      </Button>
      <Confirm open={!!revoke} danger title={t('profile.revoke')} body={revoke ? t('profile.revokeConfirm', { name: revoke.other.name }) : ''} confirmLabel={t('profile.revoke')} onClose={() => setRevoke(null)} onConfirm={async () => { await act(revoke.id, 'revoke'); setRevoke(null) }} />
    </Card>
  )
}

function InviteSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, lang } = useT()
  const [inv, setInv] = useState<{ code: string; link: string; expiresAt: number } | null>(null)
  const [qr, setQr] = useState<string | null>(null)
  useEffect(() => {
    if (!open) return
    api('/connections/invite', { body: {} }).then(async (r) => {
      setInv(r)
      // Use the origin the person is actually on, so the QR works on the LAN / deployed URL.
      const link = `${location.origin}/join?code=${r.code}`
      setQr(await QRCode.toDataURL(link, { margin: 1, width: 420, color: { dark: '#1d2a23', light: '#ffffff' } }))
    })
  }, [open])
  return (
    <Sheet open={open} onClose={onClose} title={t('profile.invite')}>
      <p className="text-ink-2">{t('profile.inviteBody')}</p>
      {inv ? (
        <div className="flex flex-col items-center gap-3 mt-4">
          <div className="text-[2.6rem] font-black tracking-[0.25em] bg-primary-soft text-primary rounded-2xl px-5 py-2">{inv.code}</div>
          {qr && <img src={qr} alt="QR" className="w-56 h-56 rounded-2xl hairline" />}
          <div className="text-sm text-muted">{t('profile.expires', { time: fmtTime(inv.expiresAt, lang) })}</div>
        </div>
      ) : (
        <div className="skeleton h-72 mt-4" />
      )}
    </Sheet>
  )
}

function Suggestions() {
  const { t, lang } = useT()
  const { refresh } = useAuth()
  const q = useQuery({ queryKey: ['insights', 'suggestions'], queryFn: () => api('/assistant/insights/suggestions') })
  const qc = useQueryClient()
  const list = q.data?.suggestions || []
  if (!list.length) return null
  return (
    <Card className="p-5 bg-sun-soft/50">
      <div className="flex items-center gap-3 mb-3">
        <IconBubble icon={Lightbulb} tone="sun" size={40} />
        <div className="text-lg font-extrabold">{t('profile.suggestions')}</div>
      </div>
      {list.map((s: any) => (
        <div key={s.id} className="py-2">
          <div className="font-bold">{s.reason[lang]}</div>
          <div className="flex gap-2 mt-2">
            <Button size="sm" icon={Sparkles} onClick={async () => { await api(`/assistant/insights/suggestions/${s.id}/accept`, { body: {} }); await refresh(); qc.invalidateQueries({ queryKey: ['insights'] }) }}>
              {t('profile.accept')}
            </Button>
            <Button size="sm" variant="ghost" onClick={async () => { await api(`/assistant/insights/suggestions/${s.id}/dismiss`, { body: {} }); qc.invalidateQueries({ queryKey: ['insights'] }) }}>
              {t('profile.dismiss')}
            </Button>
          </div>
        </div>
      ))}
    </Card>
  )
}
