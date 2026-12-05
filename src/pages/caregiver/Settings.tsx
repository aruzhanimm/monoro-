import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { LogOut, Trash2, UserPlus, Bell, Globe, Users, UserRound } from 'lucide-react'
import { useT } from '../../i18n'
import { useAuth } from '../../lib/auth'
import { api } from '../../lib/api'
import { useConnections } from '../../lib/hooks'
import { Button, Card, Field, LangSwitch, Confirm, Badge, IconBubble, Sheet, useToast } from '../../components/ui'
import { Avatar } from '../../components/People'
import { PushSetup } from '../../components/PushSetup'
import { CodeConnect } from '../auth/CaregiverOnboarding'
import { RELATIONS } from '../auth/Auth'

export function SettingsPage() {
  const { t } = useT()
  const { user, updateMe, logout } = useAuth()
  const nav = useNavigate()
  const qc = useQueryClient()
  const toast = useToast()
  const conns = useConnections()
  const [form, setForm] = useState({ name: user!.name, phone: user!.phone || '', relation: user!.relation || 'daughter' })
  const [revoke, setRevoke] = useState<any>(null)
  const [del, setDel] = useState(false)
  const [pw, setPw] = useState('')
  const [connect, setConnect] = useState(false)
  return (
    <div className="flex flex-col gap-5 max-w-3xl">
      <h1 className="font-display text-[1.9rem] font-semibold">{t('settings.title')}</h1>
      <Card className="p-5">
        <div className="flex items-center gap-3 mb-4"><IconBubble icon={UserRound} size={40} /><div className="text-lg font-extrabold">{t('settings.profile')}</div></div>
        <div className="grid sm:grid-cols-3 gap-3">
          <Field label={t('auth.name')}><input className="field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label={t('auth.phone')}><input className="field" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
          <Field label={t('auth.relation')}>
            <select className="field" value={form.relation} onChange={(e) => setForm({ ...form, relation: e.target.value })}>
              {RELATIONS.map((r) => <option key={r} value={r}>{t(`rel.${r}`)}</option>)}
            </select>
          </Field>
        </div>
        <Button className="mt-3" onClick={async () => { await updateMe(form); toast({ title: t('common.saved'), tone: 'mint' }) }}>{t('common.save')}</Button>
      </Card>
      <Card className="p-5">
        <div className="flex items-center gap-3 mb-3"><IconBubble icon={Globe} tone="sky" size={40} /><div className="text-lg font-extrabold">{t('settings.language')}</div></div>
        <LangSwitch onChange={(l) => updateMe({ language: l })} />
      </Card>
      <Card className="p-5">
        <div className="flex items-center gap-3 mb-3"><IconBubble icon={Users} tone="lavender" size={40} /><div className="text-lg font-extrabold">{t('settings.connections')}</div></div>
        {conns.data?.connections.map((c: any) => (
          <div key={c.id} className="py-3 border-b border-line last:border-0">
            <div className="flex items-center gap-3">
              <Avatar src={c.other.photo} name={c.other.name} size={48} />
              <div className="flex-1">
                <div className="font-extrabold">{c.other.name} {c.other.isDemo && <Badge tone="sun">{t('common.demo')}</Badge>}</div>
                <div className="text-sm text-muted">{t(`status.${c.status === 'active' ? 'confirmed' : 'pending'}`)}</div>
              </div>
              <Button size="sm" variant="ghost" onClick={() => setRevoke(c)}>{t('profile.revoke')}</Button>
            </div>
            <div className="text-xs text-muted mt-2">{t('settings.permissions')}: {Object.entries(c.permissions).filter(([, v]) => v).map(([k]) => t(`settings.perms.${k}`)).join(' · ')}</div>
          </div>
        ))}
        <Button variant="soft" icon={UserPlus} className="mt-3" onClick={() => setConnect(true)}>{t('settings.addPerson')}</Button>
      </Card>
      <Card className="p-5">
        <div className="flex items-center gap-3 mb-3"><IconBubble icon={Bell} tone="sun" size={40} /><div className="text-lg font-extrabold">{t('profile.notifications')}</div></div>
        <PushSetup />
      </Card>
      <Card className="p-5 flex flex-col gap-2">
        <Button variant="outline" icon={LogOut} onClick={() => { logout(); nav('/welcome', { replace: true }) }}>{t('auth.logout')}</Button>
        <Button variant="ghost" icon={Trash2} className="text-rose" onClick={() => setDel(true)}>{t('profile.deleteAccount')}</Button>
      </Card>
      <Confirm open={!!revoke} danger title={t('profile.revoke')} body={revoke ? t('profile.revokeConfirm', { name: revoke.other.name }) : ''} confirmLabel={t('profile.revoke')} onClose={() => setRevoke(null)} onConfirm={async () => { await api(`/connections/${revoke.id}/revoke`, { body: {} }); setRevoke(null); qc.invalidateQueries() }} />
      <Confirm open={del} danger title={t('profile.deleteAccount')} body={t('profile.deleteConfirm')} confirmLabel={t('common.delete')} onClose={() => setDel(false)} onConfirm={async () => { try { await api('/auth/me', { method: 'DELETE', body: { password: pw } }); logout(); nav('/welcome') } catch (e: any) { toast({ title: t(`errors.${e.code}`), tone: 'rose' }) } }}>
        {!user!.isDemo && <input className="field" type="password" placeholder={t('profile.password')} value={pw} onChange={(e) => setPw(e.target.value)} />}
      </Confirm>
      <Sheet open={connect} onClose={() => setConnect(false)} title={t('settings.addPerson')}>
        <CodeConnect onConnected={() => { setConnect(false); qc.invalidateQueries() }} />
      </Sheet>
    </div>
  )
}
