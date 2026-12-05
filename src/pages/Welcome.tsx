import { motion } from 'framer-motion'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { CalendarHeart, MessageCircleHeart, HeartHandshake, ArrowRight, PlayCircle, UserRound, Users } from 'lucide-react'
import { Logo } from '../components/Logo'
import { Companion } from '../components/People'
import { Button, LangSwitch, IconBubble, useToast } from '../components/ui'
import { Blobs } from './Splash'
import { useT } from '../i18n'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { tzNow } from '../lib/format'

const item = { hidden: { opacity: 0, y: 18 }, show: { opacity: 1, y: 0, transition: { duration: 0.55, ease: [0.2, 0.8, 0.2, 1] as const } } }

export function Welcome() {
  const { t, lang } = useT()
  const nav = useNavigate()
  const [sp] = useSearchParams()
  const { setSession } = useAuth()
  const toast = useToast()
  const [busy, setBusy] = useState<string | null>(null)
  const next = sp.get('next')

  async function demo(role: 'person' | 'caregiver') {
    setBusy(role)
    try {
      const r = await api('/demo/start', { body: { role, lang, timezone: tzNow() } })
      setSession(r.token, r.user)
      nav(role === 'person' ? '/p/home' : '/c/overview', { replace: true })
    } catch (e: any) {
      toast({ title: t(`errors.${e.code}`) || t('common.errorTitle'), tone: 'rose' })
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="min-h-dvh bg-bg relative overflow-hidden">
      <Blobs />
      <div className="relative max-w-6xl mx-auto px-5 pt-safe">
        <header className="flex items-center justify-between py-4">
          <Logo />
          <LangSwitch compact />
        </header>

        <motion.main variants={{ show: { transition: { staggerChildren: 0.08 } } }} initial="hidden" animate="show" className="grid landscape:grid-cols-[1.05fr_0.95fr] lg:grid-cols-[1.05fr_0.95fr] gap-8 lg:gap-14 items-center pt-4 pb-10 lg:pt-12">
          <div className="order-2 landscape:order-1 lg:order-1">
            <motion.div variants={item} className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-surface/80 hairline text-sm font-bold text-ink-2 backdrop-blur">
              <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
              {t('welcome.hello')}
            </motion.div>
            <motion.h1 variants={item} className="font-display font-semibold text-[2.15rem] leading-[1.08] sm:text-5xl lg:text-[3.6rem] mt-5 text-ink">
              {t('welcome.title')}
            </motion.h1>
            <motion.p variants={item} className="text-lg sm:text-xl text-ink-2 mt-4 max-w-xl leading-relaxed">
              {t('welcome.subtitle')}
            </motion.p>

            <motion.div variants={item} className="flex flex-col sm:flex-row gap-3 mt-7">
              <Button size="lg" icon={ArrowRight} className="sm:px-8 flex-row-reverse" onClick={() => nav(`/register${next ? `?next=${encodeURIComponent(next)}` : ''}`)}>
                {t('welcome.start')}
              </Button>
              <Button size="lg" variant="surface" onClick={() => nav(`/login${next ? `?next=${encodeURIComponent(next)}` : ''}`)}>
                {t('welcome.login')}
              </Button>
            </motion.div>

            <motion.div variants={item} className="mt-8 card p-4 sm:p-5 bg-surface/90 backdrop-blur">
              <div className="flex items-center gap-2 font-extrabold text-ink">
                <PlayCircle size={20} className="text-primary" /> {t('welcome.demoTitle')}
              </div>
              <div className="grid sm:grid-cols-2 gap-2.5 mt-3">
                <Button variant="soft" icon={UserRound} loading={busy === 'person'} onClick={() => demo('person')} className="justify-start">
                  {t('welcome.demoPerson')}
                </Button>
                <Button variant="soft" icon={Users} loading={busy === 'caregiver'} onClick={() => demo('caregiver')} className="justify-start">
                  {t('welcome.demoCaregiver')}
                </Button>
              </div>
              <p className="text-xs text-muted mt-2.5">{t('welcome.demoNote')}</p>
            </motion.div>
          </div>

          <motion.aside variants={item} className="order-1 landscape:order-2 lg:order-2 relative flex justify-center landscape:sticky landscape:top-6">
            <div className="relative w-full max-w-md">
              <div className="absolute inset-0 rounded-[48px] bg-surface/70 hairline shadow-lift backdrop-blur" />
              <div className="relative grid grid-cols-2 gap-2 px-4 pt-8 pb-6">
                {(['aya', 'arman'] as const).map((c, i) => (
                  <motion.div key={c} className="flex flex-col items-center" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 160, damping: 14, delay: 0.2 + i * 0.15 }}>
                    <Companion who={c} state="greeting" size={170} />
                    <div className="font-extrabold text-lg mt-1">{t(`companions.${c}`)}</div>
                    <div className="text-sm text-muted text-center">{t(`companions.${c}Desc`)}</div>
                  </motion.div>
                ))}
              </div>
              <p className="relative text-center font-bold text-ink-2 px-6 pb-6">{t('welcome.f2d')}</p>
            </div>
          </motion.aside>
        </motion.main>

        <motion.section initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }} className="grid md:grid-cols-3 gap-3 pb-8">
          {[
            [CalendarHeart, 'peach', 'f1'],
            [MessageCircleHeart, 'lavender', 'f2'],
            [HeartHandshake, 'sky', 'f3'],
          ].map(([Icon, tone, k]) => (
            <div key={k as string} className="card p-5 flex gap-4 items-start">
              <IconBubble icon={Icon as any} tone={tone as any} />
              <div>
                <div className="font-extrabold text-lg">{t(`welcome.${k}`)}</div>
                <div className="text-muted">{t(`welcome.${k}d`)}</div>
              </div>
            </div>
          ))}
        </motion.section>
        <p className="text-center text-sm text-muted pb-8 max-w-2xl mx-auto">{t('welcome.notMedical')}</p>
      </div>
    </div>
  )
}

function FloatCard({ className, delay, icon, tone, title }: { className: string; delay: number; icon: any; tone: any; title: string }) {
  return (
    <motion.div className={`absolute ${className} card px-3.5 py-2.5 hidden sm:flex items-center gap-2.5`} initial={{ opacity: 0, y: 12, scale: 0.9 }} animate={{ opacity: 1, y: [0, -6, 0], scale: 1 }} transition={{ delay, y: { duration: 5, repeat: Infinity, ease: 'easeInOut', delay } }}>
      <IconBubble icon={icon} tone={tone} size={36} />
      <span className="font-extrabold text-[0.95rem] whitespace-nowrap">{title}</span>
    </motion.div>
  )
}
