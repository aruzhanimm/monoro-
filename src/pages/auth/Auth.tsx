import { motion, AnimatePresence } from 'framer-motion'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Check } from 'lucide-react'
import { Logo } from '../../components/Logo'
import { Button, Field, LangSwitch, cx } from '../../components/ui'
import { Avatar } from '../../components/People'
import { Mascot } from '../../components/Mascot'
import { Blobs } from '../Splash'
import { useT } from '../../i18n'
import { api } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { tzNow } from '../../lib/format'

export function AuthShell({ children, back }: { children: React.ReactNode; back?: () => void }) {
  const nav = useNavigate()
  const { t } = useT()
  return (
    <div className="min-h-dvh bg-bg relative overflow-hidden">
      <Blobs />
      <div className="relative max-w-lg mx-auto px-5 pt-safe pb-safe">
        <header className="grid grid-cols-[auto_1fr] items-center gap-3 py-4 min-[420px]:grid-cols-[auto_1fr_auto]">
          <button onClick={back || (() => nav(-1))} className="col-start-1 row-start-1 grid size-11 place-items-center rounded-2xl bg-surface hairline" aria-label={t('common.back')}>
            <ArrowLeft size={22} />
          </button>
          <div className="col-span-2 col-start-1 row-start-2 justify-self-center min-[420px]:col-span-1 min-[420px]:col-start-2 min-[420px]:row-start-1">
            <Logo size={30} />
          </div>
          <div className="col-start-2 row-start-1 justify-self-end min-[420px]:col-start-3">
            <LangSwitch compact />
          </div>
        </header>
        {children}
      </div>
    </div>
  )
}

function afterAuth(user: any, next: string | null) {
  if (user.role === 'person') return user.profile?.onboardingDone ? next || '/p/home' : '/onboarding'
  return next || '/cg-onboarding'
}

export function Login() {
  const { t } = useT()
  const nav = useNavigate()
  const [sp] = useSearchParams()
  const next = sp.get('next')
  const authSearch = next ? `?next=${encodeURIComponent(next)}` : ''
  const { setSession } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setErr(null)
    try {
      const r = await api('/auth/login', { body: { email, password } })
      setSession(r.token, r.user)
      nav(r.user.role === 'caregiver' ? next || '/c/overview' : afterAuth(r.user, next), { replace: true })
    } catch (e: any) {
      setErr(e.code)
    } finally {
      setBusy(false)
    }
  }
  return (
    <AuthShell back={() => nav(`/welcome${authSearch}`)}>
      <motion.form onSubmit={submit} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="card p-6 mt-4 flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <Mascot size={64} state="greeting" />
          <h1 className="font-display text-2xl font-semibold">{t('auth.loginTitle')}</h1>
        </div>
        <Field label={t('auth.email')}>
          <input className="field" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        <Field label={t('auth.password')}>
          <input className="field" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </Field>
        {err && <div className="text-rose font-bold" role="alert">{t(`errors.${err}`)}</div>}
        <Button size="lg" full loading={busy} type="submit">
          {t('auth.login')}
        </Button>
        <Link to={`/register${authSearch}`} className="text-center font-bold text-primary">
          {t('auth.noAccount')}
        </Link>
      </motion.form>
    </AuthShell>
  )
}

const RELATIONS = ['daughter', 'son', 'granddaughter', 'grandson', 'wife', 'husband', 'sister', 'brother', 'daughter_in_law', 'son_in_law', 'friend', 'neighbor', 'caregiver', 'other']

export function Register() {
  const { t, lang } = useT()
  const nav = useNavigate()
  const [sp] = useSearchParams()
  const next = sp.get('next')
  const authSearch = next ? `?next=${encodeURIComponent(next)}` : ''
  const { setSession } = useAuth()
  const [role, setRole] = useState<'person' | 'caregiver' | null>((sp.get('role') as any) || (next?.startsWith('/join') ? 'caregiver' : null))
  const [form, setForm] = useState({ name: '', email: '', password: '', phone: '', relation: 'daughter' })
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const up = (k: keyof typeof form) => (e: any) => setForm((f) => ({ ...f, [k]: e.target.value }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setErr(null)
    try {
      const r = await api('/auth/register', { body: { ...form, role, language: lang, timezone: tzNow() } })
      setSession(r.token, r.user)
      nav(afterAuth(r.user, next), { replace: true })
    } catch (e: any) {
      setErr(e.code)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell back={() => (role ? setRole(null) : nav(`/welcome${authSearch}`))}>
      <AnimatePresence mode="wait">
        {!role ? (
          <motion.div key="roles" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="mt-4">
            <h1 className="font-display text-[1.7rem] leading-tight font-semibold mb-5">{t('auth.rolesTitle')}</h1>
            <div className="flex flex-col gap-4">
              <RoleCard
                onClick={() => setRole('person')}
                title={t('auth.rolePerson')}
                desc={t('auth.rolePersonDesc')}
                tone="var(--mint-soft)"
                art={
                  <div className="relative w-28 h-28 shrink-0">
                    <Avatar src={'illu:avatar:{"g":"f","age":"senior","skin":1,"hair":"scarf","hairColor":"#8a7a6e","bg":"mint","glasses":true}'} size={96} ring className="absolute left-0 top-0" />
                    <div className="absolute -right-1 -bottom-1"><Mascot size={60} /></div>
                  </div>
                }
              />
              <RoleCard
                onClick={() => setRole('caregiver')}
                title={t('auth.roleCaregiver')}
                desc={t('auth.roleCaregiverDesc')}
                tone="var(--lavender-soft)"
                art={
                  <div className="relative w-28 h-28 shrink-0">
                    <Avatar src={'illu:avatar:{"g":"f","age":"adult","skin":2,"hair":"long","hairColor":"#2b1d16","bg":"lavender","earrings":true}'} size={78} ring className="absolute left-0 top-0" />
                    <Avatar src={'illu:avatar:{"g":"m","age":"adult","skin":1,"hair":"short","hairColor":"#231712","bg":"sky"}'} size={70} ring className="absolute right-0 bottom-0" />
                  </div>
                }
              />
            </div>
          </motion.div>
        ) : (
          <motion.form key="form" onSubmit={submit} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }} className="card p-6 mt-4 flex flex-col gap-4">
            <h1 className="font-display text-2xl font-semibold">{t('auth.registerTitle')}</h1>
            <div className="text-sm font-bold text-primary bg-primary-soft rounded-xl px-3 py-2">{role === 'person' ? t('auth.rolePerson') : t('auth.roleCaregiver')}</div>
            <Field label={t('auth.name')}>
              <input className="field" value={form.name} onChange={up('name')} autoComplete="given-name" required />
            </Field>
            {role === 'caregiver' && (
              <>
                <Field label={t('auth.relation')}>
                  <select className="field" value={form.relation} onChange={up('relation')}>
                    {RELATIONS.map((r) => (
                      <option key={r} value={r}>
                        {t(`rel.${r}`)}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={`${t('auth.phone')} (${t('common.optional')})`}>
                  <input className="field" type="tel" value={form.phone} onChange={up('phone')} autoComplete="tel" />
                </Field>
              </>
            )}
            <Field label={t('auth.email')}>
              <input className="field" type="email" value={form.email} onChange={up('email')} autoComplete="email" inputMode="email" required />
            </Field>
            <Field label={t('auth.password')} hint={t('auth.passwordHint')}>
              <input className="field" type="password" value={form.password} onChange={up('password')} autoComplete="new-password" minLength={6} required />
            </Field>
            {role === 'person' && <p className="text-sm text-muted">{t('onb.assisted')}</p>}
            {err && <div className="text-rose font-bold" role="alert">{t(`errors.${err}`)}</div>}
            <Button size="lg" full loading={busy} type="submit">
              {t('auth.register')}
            </Button>
            <Link to={`/login${authSearch}`} className="text-center font-bold text-primary">
              {t('auth.haveAccount')}
            </Link>
          </motion.form>
        )}
      </AnimatePresence>
    </AuthShell>
  )
}

function RoleCard({ title, desc, art, onClick, tone }: { title: string; desc: string; art: React.ReactNode; onClick: () => void; tone: string }) {
  return (
    <motion.button whileHover={{ y: -3 }} whileTap={{ scale: 0.98 }} onClick={onClick} className={cx('card p-5 flex items-center gap-4 text-left relative overflow-hidden')}>
      <div className="absolute -right-10 -top-10 w-40 h-40 rounded-full" style={{ background: tone }} />
      <div className="relative">{art}</div>
      <div className="relative flex-1">
        <div className="text-xl font-extrabold">{title}</div>
        <div className="text-ink-2 mt-1">{desc}</div>
      </div>
      <div className="relative w-9 h-9 rounded-full bg-primary text-primary-ink grid place-items-center shrink-0">
        <Check size={18} />
      </div>
    </motion.button>
  )
}

export { RELATIONS }
