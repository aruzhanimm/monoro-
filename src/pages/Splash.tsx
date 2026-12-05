import { motion } from 'framer-motion'
import { Logo } from '../components/Logo'

export function Splash() {
  return (
    <div className="min-h-dvh grid place-items-center bg-bg">
      <Logo size={44} />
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
