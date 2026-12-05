import { motion, useReducedMotion } from 'framer-motion'
import { useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { UserRound, Users, X } from 'lucide-react'
import { LogoMark } from '../components/Logo'
import { Button, LangSwitch } from '../components/ui'
import { useT } from '../i18n'
import { api, ApiError } from '../lib/api'
import { useAuth } from '../lib/auth'
import { tzNow } from '../lib/format'
import type { User } from '../lib/types'

type DemoRole = 'person' | 'caregiver'
const introEase = [0.2, 0.8, 0.2, 1] as const

export function Welcome() {
  const { t, lang } = useT()
  const nav = useNavigate()
  const [sp] = useSearchParams()
  const { setSession } = useAuth()
  const reducedMotion = useReducedMotion()
  const demoDialog = useRef<HTMLDialogElement>(null)
  const [busy, setBusy] = useState<DemoRole | null>(null)
  const [error, setError] = useState('')
  const next = sp.get('next')
  const authSearch = next ? `?next=${encodeURIComponent(next)}` : ''

  function openDemo() {
    setError('')
    demoDialog.current?.showModal()
  }

  async function startDemo(role: DemoRole) {
    setBusy(role)
    setError('')
    try {
      const r = await api<{ token: string; user: User }>('/demo/start', { body: { role, lang, timezone: tzNow() } })
      setSession(r.token, r.user)
      nav(role === 'person' ? '/p/home' : '/c/overview', { replace: true })
    } catch (e) {
      const key = e instanceof ApiError ? `errors.${e.code}` : 'common.errorTitle'
      const msg = t(key)
      setError(msg === key ? t('common.errorTitle') : msg)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="min-h-dvh bg-bg">
      <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-4 pt-safe sm:px-8">
        <header className="flex items-center justify-end gap-2 py-4">
          <Button type="button" size="sm" variant="outline" aria-haspopup="dialog" className="min-h-11" onClick={openDemo}>
            {t('common.demo')}
          </Button>
          <LangSwitch compact />
        </header>

        <main className="flex flex-1 flex-col items-center justify-center gap-7 pt-4 pb-12 text-center sm:gap-9">
          <motion.div
            className="flex flex-col items-center gap-5"
            initial={reducedMotion ? false : { opacity: 0, scale: 0.85, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.55, ease: introEase }}
          >
            <div className="relative grid size-28 place-items-center sm:size-32">
              <div aria-hidden className="absolute -inset-8 rounded-full bg-mint-soft blur-2xl" />
              <div className="relative grid size-full place-items-center rounded-[32px] bg-surface/90 shadow-lift hairline">
                <LogoMark size={90} />
              </div>
            </div>
            <h1 className="font-display text-[clamp(2.125rem,8vw,3.375rem)] leading-tight font-bold text-ink">{t('brand.name')}</h1>
          </motion.div>

          <motion.div
            className="flex w-full max-w-xs flex-col gap-3"
            initial={reducedMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.35, ease: introEase }}
          >
            <Button size="lg" onClick={() => nav(`/login${authSearch}`)}>{t('auth.login')}</Button>
            <Button variant="outline" onClick={() => nav(`/register${authSearch}`)}>{t('auth.register')}</Button>
          </motion.div>
        </main>
      </div>

      <dialog
        ref={demoDialog}
        aria-labelledby="demo-title"
        onCancel={(e) => { if (busy) e.preventDefault() }}
        onClick={(e) => { if (!busy && e.target === e.currentTarget) e.currentTarget.close() }}
        className="inset-x-0 top-auto bottom-0 m-0 max-h-[90dvh] w-full max-w-none rounded-t-[28px] bg-surface text-ink shadow-lift backdrop:bg-black/30 sm:inset-0 sm:m-auto sm:max-w-sm sm:rounded-[28px]"
      >
        <div className="px-5 pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 id="demo-title" className="text-xl font-extrabold">{t('common.demo')}</h2>
            <button type="button" aria-label={t('common.close')} disabled={busy !== null} onClick={() => demoDialog.current?.close()} className="grid size-11 place-items-center rounded-full bg-bg-2 text-ink-2 disabled:opacity-50">
              <X size={20} />
            </button>
          </div>
          <div className="grid gap-2.5">
            <Button variant="soft" icon={UserRound} loading={busy === 'person'} disabled={busy !== null} onClick={() => startDemo('person')} className="h-auto min-h-12 justify-start py-2 text-left">
              {t('demo.person')}
            </Button>
            <Button variant="soft" icon={Users} loading={busy === 'caregiver'} disabled={busy !== null} onClick={() => startDemo('caregiver')} className="h-auto min-h-12 justify-start py-2 text-left">
              {t('demo.caregiver')}
            </Button>
          </div>
          {error && <p role="alert" className="mt-3 text-sm font-bold text-rose">{error}</p>}
        </div>
      </dialog>
    </div>
  )
}
