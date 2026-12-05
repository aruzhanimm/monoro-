import { motion, AnimatePresence } from 'framer-motion'
import { createContext, useCallback, useContext, useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import {
  Pill, Utensils, GlassWater, Footprints, Users, Stethoscope, Sofa, Home as HomeIcon, Sparkles, X, Check, AlertCircle, Loader2, WifiOff,
  type LucideIcon,
} from 'lucide-react'
import { useT, LANGS, type Lang } from '../i18n'
import { Mascot, type MascotState } from './Mascot'
import { Companion } from './People'
import type { Prefs } from '../lib/types'

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

// ---------------- Button ----------------
type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'soft' | 'ghost' | 'outline' | 'danger' | 'surface'
  size?: 'sm' | 'md' | 'lg' | 'xl'
  icon?: LucideIcon
  loading?: boolean
  full?: boolean
}
export function Button({ variant = 'primary', size = 'md', icon: Icon, loading, full, className, children, disabled, ...rest }: BtnProps) {
  const v = {
    primary: 'bg-primary text-primary-ink shadow-soft hover:brightness-110',
    soft: 'bg-primary-soft text-primary hover:brightness-[0.97]',
    ghost: 'bg-transparent text-ink-2 hover:bg-bg-2',
    outline: 'bg-surface text-ink hairline hover:bg-surface-2',
    danger: 'bg-rose text-white shadow-soft hover:brightness-110',
    surface: 'bg-surface text-ink shadow-soft hairline hover:bg-surface-2',
  }[variant]
  const s = {
    sm: 'h-10 px-4 text-[0.9rem] rounded-xl gap-1.5',
    md: 'h-12 px-5 text-base rounded-2xl gap-2',
    lg: 'min-h-16 px-6 text-lg rounded-[22px] gap-3',
    xl: 'min-h-20 px-7 text-[1.35rem] rounded-[26px] gap-3',
  }[size]
  return (
    <motion.button
      whileTap={disabled || loading ? undefined : { scale: 0.97 }}
      className={cx('inline-flex items-center justify-center font-extrabold select-none transition disabled:opacity-50 disabled:cursor-not-allowed', v, s, full && 'w-full', className)}
      disabled={disabled || loading}
      {...(rest as any)}
    >
      {loading ? <Loader2 className="animate-spin" size={size === 'xl' ? 28 : 20} /> : Icon && <Icon size={size === 'xl' ? 30 : size === 'lg' ? 26 : 20} strokeWidth={2.4} />}
      {children}
    </motion.button>
  )
}

export function IconBubble({ icon: Icon, tone = 'primary', size = 48, className }: { icon: LucideIcon; tone?: Tone; size?: number; className?: string }) {
  const t = TONES[tone]
  return (
    <div className={cx('grid place-items-center rounded-2xl shrink-0', className)} style={{ width: size, height: size, background: t.bg, color: t.fg }}>
      <Icon size={size * 0.5} strokeWidth={2.3} />
    </div>
  )
}

export type Tone = 'primary' | 'mint' | 'lavender' | 'peach' | 'sky' | 'sun' | 'rose' | 'neutral'
export const TONES: Record<Tone, { bg: string; fg: string }> = {
  primary: { bg: 'var(--primary-soft)', fg: 'var(--primary)' },
  mint: { bg: 'var(--mint-soft)', fg: '#2f8a62' },
  lavender: { bg: 'var(--lavender-soft)', fg: '#5b49c0' },
  peach: { bg: 'var(--peach-soft)', fg: '#b6512f' },
  sky: { bg: 'var(--sky-soft)', fg: '#23679c' },
  sun: { bg: 'var(--sun-soft)', fg: '#986c07' },
  rose: { bg: 'var(--rose-soft)', fg: '#b23a45' },
  neutral: { bg: 'var(--bg-2)', fg: 'var(--ink-2)' },
}

export const CATEGORY: Record<string, { icon: LucideIcon; tone: Tone }> = {
  medication: { icon: Pill, tone: 'lavender' },
  meal: { icon: Utensils, tone: 'peach' },
  water: { icon: GlassWater, tone: 'sky' },
  walk: { icon: Footprints, tone: 'mint' },
  meeting: { icon: Users, tone: 'sun' },
  doctor: { icon: Stethoscope, tone: 'rose' },
  rest: { icon: Sofa, tone: 'lavender' },
  chores: { icon: HomeIcon, tone: 'sun' },
  personal: { icon: Sparkles, tone: 'primary' },
}

export const STATUS_TONE: Record<string, Tone> = {
  scheduled: 'neutral', pending: 'sun', done: 'mint', snoozed: 'sky', needs_help: 'rose', missed: 'peach', caregiver_confirmed: 'mint', cancelled: 'neutral', planned: 'sun', confirmed: 'mint',
}
export function StatusPill({ status, className }: { status: string; className?: string }) {
  const { t } = useT()
  const tone = TONES[STATUS_TONE[status] || 'neutral']
  return (
    <span className={cx('inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[0.78rem] font-bold whitespace-nowrap', className)} style={{ background: tone.bg, color: tone.fg }}>
      {(status === 'done' || status === 'caregiver_confirmed' || status === 'confirmed') && <Check size={13} strokeWidth={3} />}
      {t(`status.${status}`)}
    </span>
  )
}
export function Badge({ children, tone = 'neutral', className }: { children: ReactNode; tone?: Tone; className?: string }) {
  const c = TONES[tone]
  return (
    <span className={cx('inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[0.75rem] font-extrabold uppercase tracking-wide', className)} style={{ background: c.bg, color: c.fg }}>
      {children}
    </span>
  )
}

export function Card({ children, className, onClick, as = 'div' }: { children: ReactNode; className?: string; onClick?: () => void; as?: 'div' | 'button' }) {
  if (onClick || as === 'button')
    return (
      <motion.button whileTap={{ scale: 0.985 }} onClick={onClick} className={cx('card text-left w-full block', className)}>
        {children}
      </motion.button>
    )
  return <div className={cx('card', className)}>{children}</div>
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('skeleton', className)} />
}

export function Empty({ title, body, icon: Icon = Sparkles, action }: { title: string; body?: string; icon?: LucideIcon; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center py-10 px-6 gap-3">
      <IconBubble icon={Icon} tone="neutral" size={64} />
      <div className="text-lg font-extrabold">{title}</div>
      {body && <div className="text-muted max-w-sm">{body}</div>}
      {action}
    </div>
  )
}

export function ErrorState({ error, onRetry }: { error?: any; onRetry?: () => void }) {
  const { t } = useT()
  const offline = error?.code === 'network'
  return (
    <div className="card p-6 flex flex-col items-center text-center gap-3">
      <IconBubble icon={offline ? WifiOff : AlertCircle} tone="rose" size={56} />
      <div className="font-extrabold text-lg">{offline ? t('common.offline') : t('common.errorTitle')}</div>
      <div className="text-muted">{error?.code && error.code !== 'network' ? t(`errors.${error.code}`) : t('common.errorBody')}</div>
      {onRetry && (
        <Button variant="soft" onClick={onRetry}>
          {t('common.retry')}
        </Button>
      )}
    </div>
  )
}

export function Toggle({ checked, onChange, label, desc, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; desc?: ReactNode; disabled?: boolean }) {
  return (
    <label className={cx('flex items-center gap-4 py-3 cursor-pointer', disabled && 'opacity-50')}>
      <div className="flex-1 min-w-0">
        <div className="font-bold">{label}</div>
        {desc && <div className="text-sm text-muted">{desc}</div>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx('relative w-14 h-8 rounded-full transition-colors shrink-0', checked ? 'bg-primary' : 'bg-line')}
      >
        <motion.span layout className="absolute top-1 w-6 h-6 rounded-full bg-white shadow" style={{ left: checked ? 28 : 4 }} transition={{ type: 'spring', stiffness: 500, damping: 30 }} />
      </button>
    </label>
  )
}

export function Segmented<T extends string | number>({ value, onChange, options, size = 'md' }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; size?: 'md' | 'lg' }) {
  return (
    <div className="flex p-1 rounded-2xl bg-bg-2 gap-1 overflow-x-auto no-scrollbar">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          onClick={() => onChange(o.value)}
          className={cx('flex-1 whitespace-nowrap rounded-xl font-bold transition-colors px-3', size === 'lg' ? 'h-14 text-lg' : 'h-10 text-[0.92rem]', value === o.value ? 'bg-surface text-ink shadow-soft' : 'text-muted')}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Field({ label, hint, children, className }: { label: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cx('block', className)}>
      <div className="text-sm font-bold text-ink-2 mb-1.5">{label}</div>
      {children}
      {hint && <div className="text-xs text-muted mt-1">{hint}</div>}
    </label>
  )
}

// ---------------- Sheet / Dialog ----------------
export function Sheet({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', k)
      document.body.style.overflow = ''
    }
  }, [open, onClose])
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true">
          <motion.div className="absolute inset-0 bg-black/35 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div
            className={cx('relative w-full bg-surface rounded-t-[32px] sm:rounded-[32px] shadow-lift max-h-[92dvh] flex flex-col', wide ? 'sm:max-w-3xl' : 'sm:max-w-lg')}
            initial={{ y: 60, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 60, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 34 }}
          >
            <div className="flex items-center gap-3 px-6 pt-5 pb-3">
              <div className="w-10 h-1.5 rounded-full bg-line absolute left-1/2 -translate-x-1/2 top-2 sm:hidden" />
              <div className="flex-1 text-xl font-extrabold">{title}</div>
              <button onClick={onClose} className="w-10 h-10 grid place-items-center rounded-full bg-bg-2 text-ink-2" aria-label="close">
                <X size={20} />
              </button>
            </div>
            <div className="overflow-y-auto px-6 pb-6 pb-safe">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}

export function Confirm({ open, title, body, confirmLabel, danger, onConfirm, onClose, children }: { open: boolean; title: ReactNode; body?: ReactNode; confirmLabel: ReactNode; danger?: boolean; onConfirm: () => void; onClose: () => void; children?: ReactNode }) {
  const { t } = useT()
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      {body && <p className="text-ink-2 mb-4">{body}</p>}
      {children}
      <div className="flex gap-3 mt-4">
        <Button variant="outline" full onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button variant={danger ? 'danger' : 'primary'} full onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </Sheet>
  )
}

// ---------------- Toasts ----------------
type ToastT = { id: number; title: ReactNode; body?: ReactNode; tone?: Tone; action?: { label: string; onClick: () => void } }
const ToastCtx = createContext<(t: Omit<ToastT, 'id'>) => void>(() => {})
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastT[]>([])
  const push = useCallback((t: Omit<ToastT, 'id'>) => {
    const id = Date.now() + Math.random()
    setItems((x) => [...x.slice(-2), { ...t, id }])
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 6000)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed top-0 inset-x-0 z-[70] flex flex-col items-center gap-2 p-3 pt-safe pointer-events-none">
        <AnimatePresence>
          {items.map((i) => (
            <motion.div key={i.id} initial={{ y: -30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -30, opacity: 0 }} className="pointer-events-auto card px-4 py-3 w-full max-w-md flex items-start gap-3 mt-2">
              <div className="w-2.5 h-2.5 rounded-full mt-2 shrink-0" style={{ background: TONES[i.tone || 'primary'].fg }} />
              <div className="flex-1 min-w-0">
                <div className="font-extrabold">{i.title}</div>
                {i.body && <div className="text-sm text-ink-2">{i.body}</div>}
              </div>
              {i.action && (
                <Button size="sm" variant="soft" onClick={i.action.onClick}>
                  {i.action.label}
                </Button>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  )
}
export const useToast = () => useContext(ToastCtx)

// ---------------- language switch ----------------
export function LangSwitch({ compact, onChange }: { compact?: boolean; onChange?: (l: Lang) => void }) {
  const { lang, setLang, t } = useT()
  return (
    <div className="flex p-1 rounded-2xl bg-surface/80 backdrop-blur hairline gap-1" role="group" aria-label={t('lang.label')}>
      {LANGS.map((l) => (
        <button
          key={l}
          onClick={() => {
            setLang(l)
            onChange?.(l)
          }}
          className={cx('rounded-xl font-extrabold transition-colors', compact ? 'h-9 px-3 text-sm' : 'h-10 px-3.5', lang === l ? 'bg-primary text-primary-ink' : 'text-ink-2')}
          aria-pressed={lang === l}
        >
          {compact ? l.toUpperCase() : t(`lang.${l}`)}
        </button>
      ))}
    </div>
  )
}

/** Renders the user's chosen helper: Memoro mascot or a human companion. */
export function Helper({ prefs, state = 'idle', size = 180, level }: { prefs?: Partial<Prefs> | null; state?: MascotState; size?: number; level?: number }) {
  const who = prefs?.companion || 'mascot'
  if (who === 'aya' || who === 'arman') return <Companion who={who} state={state} size={size} />
  return <Mascot state={state} size={size} accessory={prefs?.mascotAccessory || 'scarf'} level={level} />
}

export function useHelperName(prefs?: Partial<Prefs> | null) {
  const { t } = useT()
  if (prefs?.companionName) return prefs.companionName
  if (prefs?.companion === 'aya') return t('companions.aya')
  if (prefs?.companion === 'arman') return t('companions.arman')
  return prefs?.mascotName || t('brand.mascot')
}

export function DemoBadge() {
  const { t } = useT()
  return <Badge tone="sun">{t('common.demo')}</Badge>
}
