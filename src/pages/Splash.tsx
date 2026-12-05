import { useEffect } from 'react'
import { motion } from 'framer-motion'
import { useNavigate } from 'react-router-dom'
import { Mascot } from '../components/Mascot'
import { Logo } from '../components/Logo'
import { useT } from '../i18n'

export function Splash({ still }: { still?: boolean }) {
  const nav = useNavigate()
  const { t } = useT()
  useEffect(() => {
    if (still) return
    const id = setTimeout(() => nav('/welcome', { replace: true }), 1500)
    return () => clearTimeout(id)
  }, [still, nav])
  return (
    <div className="min-h-dvh grid place-items-center bg-bg relative overflow-hidden">
      <Blobs />
      <motion.div className="flex flex-col items-center gap-6 relative" initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }}>
        <Mascot state={still ? 'idle' : 'greeting'} size={168} />
        <Logo size={44} />
        {!still && (
          <motion.p className="text-muted font-semibold" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }}>
            {t('brand.tagline')}
          </motion.p>
        )}
      </motion.div>
    </div>
  )
}

export function Blobs({ className = '' }: { className?: string }) {
  return (
    <div className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`} aria-hidden>
      <motion.div className="absolute -top-24 -left-20 w-80 h-80 rounded-full blur-3xl opacity-60" style={{ background: 'var(--mint-soft)' }} animate={{ x: [0, 20, 0], y: [0, 14, 0] }} transition={{ duration: 14, repeat: Infinity }} />
      <motion.div className="absolute top-1/3 -right-24 w-96 h-96 rounded-full blur-3xl opacity-60" style={{ background: 'var(--lavender-soft)' }} animate={{ x: [0, -18, 0], y: [0, 20, 0] }} transition={{ duration: 16, repeat: Infinity }} />
      <motion.div className="absolute -bottom-28 left-1/4 w-96 h-96 rounded-full blur-3xl opacity-60" style={{ background: 'var(--peach-soft)' }} animate={{ x: [0, 16, 0], y: [0, -12, 0] }} transition={{ duration: 18, repeat: Infinity }} />
    </div>
  )
}
