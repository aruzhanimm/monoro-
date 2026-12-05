import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { Users } from 'lucide-react'
import { AuthShell } from './Auth'
import { Button, IconBubble } from '../../components/ui'
import { useT } from '../../i18n'
import { useAuth } from '../../lib/auth'

export default function Join() {
  const [sp] = useSearchParams()
  const code = sp.get('code') || ''
  const { user, ready } = useAuth()
  const nav = useNavigate()
  const { t } = useT()
  if (!ready) return null
  if (user?.role === 'caregiver') return <Navigate to={`/cg-onboarding?code=${encodeURIComponent(code)}`} replace />
  const next = encodeURIComponent(`/join?code=${code}`)
  return (
    <AuthShell back={() => nav('/welcome')}>
      <div className="card p-6 mt-4 flex flex-col gap-4 items-center text-center">
        <IconBubble icon={Users} tone="lavender" size={64} />
        <h1 className="font-display text-2xl font-semibold">{t('join.title')}</h1>
        <div className="text-3xl font-black tracking-[0.3em]">{code}</div>
        <p className="text-ink-2">{t('join.needLogin')}</p>
        <Button size="lg" full onClick={() => nav(`/register?role=caregiver&next=${next}`)}>
          {t('auth.register')}
        </Button>
        <Button size="lg" variant="surface" full onClick={() => nav(`/login?next=${next}`)}>
          {t('auth.login')}
        </Button>
      </div>
    </AuthShell>
  )
}
