import { motion, AnimatePresence } from 'framer-motion'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import { ArrowLeft, Check, ChevronRight, Eye, ListOrdered, MapPin, Play, Puzzle, RotateCcw, Sparkles, Star, UserRound, type LucideIcon } from 'lucide-react'
import { useT } from '../../i18n'
import { useAuth } from '../../lib/auth'
import { useFamily } from '../../lib/hooks'
import { Button, Card, Helper, Segmented, cx, TONES, type Tone } from '../../components/ui'
import { PageHeader, useSpeaker } from './parts'
import { Avatar } from '../../components/People'
import type { Member } from '../../lib/types'

/* =====================================================================
   Memory games: gentle card games for the person receiving support.
   - Find the pair   (classic memory: cards are shown, flip back, find pairs)
   - Where was it?   (remember where a picture was hidden)
   - Repeat the order (cards light up in a sequence, repeat it)
   No timers that pressure, no "game over" shaming: every result is praised.
   ===================================================================== */

type Level = 'easy' | 'medium' | 'hard'
type ThemeKey = 'fruits' | 'animals' | 'home' | 'family'

const EMOJI: Record<Exclude<ThemeKey, 'family'>, string[]> = {
  fruits: ['🍎', '🍐', '🍇', '🍋', '🍓', '🍒', '🍑', '🥝', '🍉', '🍌'],
  animals: ['🐱', '🐶', '🐰', '🦊', '🐻', '🐼', '🐴', '🐑', '🐓', '🐫'],
  home: ['🫖', '☕', '🧦', '👓', '🕰️', '🔑', '🌷', '📻', '🧶', '🍞'],
}
const THEME_ICON: Record<ThemeKey, string> = { fruits: '🍎', animals: '🐱', home: '🫖', family: '' }

type Face = { kind: 'emoji'; emoji: string } | { kind: 'photo'; src: string; name: string } | { kind: 'name'; name: string; sub: string }
type GCard = { uid: number; key: string; face: Face; label: string }

// ---------------- helpers ----------------
function shuffle<T>(a: T[]): T[] {
  const b = [...a]
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[b[i], b[j]] = [b[j], b[i]]
  }
  return b
}
const rand = (n: number) => Math.floor(Math.random() * n)

/** setTimeout that is cleared automatically when the component unmounts. */
function useTimers() {
  const ids = useRef<number[]>([])
  useEffect(() => () => ids.current.forEach((i) => clearTimeout(i)), [])
  const later = useCallback((fn: () => void, ms: number) => {
    ids.current.push(window.setTimeout(fn, ms))
  }, [])
  const clear = useCallback(() => {
    ids.current.forEach((i) => clearTimeout(i))
    ids.current = []
  }, [])
  return { later, clear }
}

const record = {
  get(k: string): number | null {
    try {
      const v = localStorage.getItem(`esim.games.${k}`)
      return v ? Number(v) : null
    } catch {
      return null
    }
  },
  set(k: string, v: number) {
    try {
      localStorage.setItem(`esim.games.${k}`, String(v))
    } catch {}
  },
}

function useDisplayName() {
  const { user } = useAuth()
  return user?.profile?.preferredAddress || user?.name || ''
}
function useDefaultLevel(): Level {
  const { user } = useAuth()
  return user?.prefs.mode === 'independent' ? 'medium' : 'easy'
}
function useBig() {
  const { user } = useAuth()
  return user?.prefs.mode !== 'independent'
}

// ---------------- routes ----------------
export function Games() {
  return (
    <Routes>
      <Route index element={<GamesHub />} />
      <Route path="pairs" element={<PairsGame />} />
      <Route path="where" element={<WhereGame />} />
      <Route path="order" element={<OrderGame />} />
      <Route path="*" element={<Navigate to="/p/games" replace />} />
    </Routes>
  )
}

const GAMES: { id: 'pairs' | 'where' | 'order'; icon: LucideIcon; tone: Tone; preview: string[] }[] = [
  { id: 'pairs', icon: Puzzle, tone: 'lavender', preview: ['🍎', '🍎'] },
  { id: 'where', icon: MapPin, tone: 'sky', preview: ['🐱', '?'] },
  { id: 'order', icon: ListOrdered, tone: 'peach', preview: ['☀️', '🌸'] },
]

function GamesHub() {
  const { t } = useT()
  const nav = useNavigate()
  const { user } = useAuth()
  const big = useBig()
  return (
    <div className="max-w-xl mx-auto px-4 pt-safe pb-6">
      <PageHeader title={t('games.title')} subtitle={t('games.subtitle')} />
      <div className="flex items-end gap-2 mb-4">
        <Helper prefs={user!.prefs} state="greeting" size={big ? 96 : 84} />
        <div className="card px-4 py-3 font-bold flex-1 mb-4 text-ink-2">{t('games.calm')}</div>
      </div>
      <div className="flex flex-col gap-3">
        {GAMES.map((g, i) => (
          <motion.div key={g.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06 }}>
            <Card onClick={() => nav(`/p/games/${g.id}`)} className="p-4 flex items-center gap-4 overflow-hidden">
              <MiniCards faces={g.preview} tone={g.tone} big={big} />
              <div className="flex-1 min-w-0">
                <div className={cx('font-extrabold leading-tight', big ? 'text-xl' : 'text-lg')}>{t(`games.${g.id}`)}</div>
                <div className="text-muted leading-snug mt-0.5">{t(`games.${g.id}Desc`)}</div>
              </div>
              <ChevronRight className="text-muted shrink-0" />
            </Card>
          </motion.div>
        ))}
      </div>
    </div>
  )
}

/** Two tiny overlapping cards: one face-down, one face-up. Used as game icons. */
function MiniCards({ faces, tone, big }: { faces: string[]; tone: Tone; big?: boolean }) {
  const w = big ? 46 : 40
  return (
    <div className="relative shrink-0" style={{ width: w * 1.75, height: w * 1.35 }}>
      <div className="absolute left-0 top-1 rounded-xl card-back -rotate-8" style={{ width: w, height: w * 1.3 }} />
      <div
        className="absolute right-0 top-0 rounded-xl grid place-items-center rotate-6 font-black"
        style={{ width: w, height: w * 1.3, background: TONES[tone].bg, color: TONES[tone].fg, boxShadow: 'var(--shadow)', fontSize: w * 0.55 }}
      >
        {faces[0]}
      </div>
    </div>
  )
}

/** Entry card for the Home screen. */
export function GamesEntry({ big }: { big?: boolean }) {
  const { t } = useT()
  const nav = useNavigate()
  return (
    <motion.button
      whileTap={{ scale: 0.98 }}
      onClick={() => nav('/p/games')}
      className="card w-full text-left p-4 flex items-center gap-4 overflow-hidden relative bg-gradient-to-br from-lavender-soft via-surface to-sky-soft"
    >
      <div className="relative shrink-0" style={{ width: big ? 96 : 84, height: big ? 70 : 62 }}>
        {['🍎', '', '🐱'].map((e, i) => (
          <motion.div
            key={i}
            initial={{ rotate: 0, y: 0 }}
            animate={{ rotate: (i - 1) * 12, y: i === 1 ? -4 : 2 }}
            transition={{ delay: 0.15 + i * 0.08, type: 'spring', stiffness: 260, damping: 18 }}
            className={cx('absolute top-0 rounded-xl grid place-items-center', e ? 'bg-surface hairline' : 'card-back')}
            style={{ left: i * (big ? 26 : 22), width: big ? 44 : 40, height: big ? 60 : 54, fontSize: big ? 24 : 22, boxShadow: 'var(--shadow)' }}
          >
            {e}
          </motion.div>
        ))}
      </div>
      <div className="flex-1 min-w-0">
        <div className={cx('font-extrabold leading-tight', big ? 'text-xl' : 'text-lg')}>{t('games.homeCard')}</div>
        <div className="text-muted leading-snug">{t('games.homeCardDesc')}</div>
      </div>
      <ChevronRight className="text-muted shrink-0" />
    </motion.button>
  )
}

// ---------------- shared game UI ----------------
function GameTop({ title, right }: { title: string; right?: ReactNode }) {
  const nav = useNavigate()
  const { t } = useT()
  return (
    <div className="flex items-center gap-3 pt-safe pt-4 pb-3">
      <button onClick={() => nav('/p/games')} className="w-12 h-12 rounded-2xl bg-surface hairline grid place-items-center text-ink-2 shrink-0" aria-label={t('common.back')}>
        <ArrowLeft />
      </button>
      <h1 className="font-display font-semibold text-[1.3rem] leading-tight flex-1 min-w-0">{title}</h1>
      {right}
    </div>
  )
}

function Chip({ children, tone = 'neutral' }: { children: ReactNode; tone?: Tone }) {
  return (
    <span className="inline-flex items-center gap-1.5 px-3 h-9 rounded-full font-extrabold text-[0.95rem] whitespace-nowrap" style={{ background: TONES[tone].bg, color: TONES[tone].fg }}>
      {children}
    </span>
  )
}

function FaceView({ face }: { face: Face }) {
  if (face.kind === 'emoji')
    return (
      <div className="w-full h-full grid place-items-center select-none" style={{ containerType: 'inline-size' }}>
        <span style={{ fontSize: '52cqw', lineHeight: 1 }}>{face.emoji}</span>
      </div>
    )
  if (face.kind === 'photo')
    return (
      <div className="w-full h-full relative bg-bg-2">
        <Avatar src={face.src} name={face.name} size={400} className="!w-full !h-full !rounded-none" />
      </div>
    )
  return (
    <div className="w-full h-full flex flex-col items-center justify-center text-center p-1.5 bg-lavender-soft/70" style={{ containerType: 'inline-size' }}>
      <UserRound className="text-[#5b49c0] mb-1" style={{ width: '28cqw', height: '28cqw' }} />
      <div className="font-extrabold leading-tight break-words w-full" style={{ fontSize: 'clamp(0.75rem, 17cqw, 1.5rem)' }}>
        {face.name}
      </div>
      {face.sub && (
        <div className="font-bold text-muted leading-tight w-full truncate" style={{ fontSize: 'clamp(0.6rem, 12cqw, 1rem)' }}>
          {face.sub}
        </div>
      )}
    </div>
  )
}

type CardState = 'matched' | 'wrong' | 'target' | undefined
function FlipCard({ card, up, state, onClick, disabled }: { card: GCard; up: boolean; state?: CardState; onClick?: () => void; disabled?: boolean }) {
  return (
    <motion.button
      type="button"
      whileTap={disabled ? undefined : { scale: 0.94 }}
      animate={state === 'matched' ? { scale: [1, 1.07, 1] } : { scale: 1 }}
      transition={{ duration: 0.4 }}
      onClick={onClick}
      disabled={disabled}
      aria-label={up ? card.label : '?'}
      className={cx('flip-scene aspect-[3/4] w-full block', disabled ? 'cursor-default' : 'cursor-pointer')}
    >
      <div className={cx('flip-inner', up && 'is-up', state === 'wrong' && 'wiggle')}>
        <div className="flip-face card-back grid place-items-center">
          <Sparkles className="text-white/85 w-1/3 h-1/3" strokeWidth={2} />
        </div>
        <div className={cx('flip-face flip-front card-front', state && `is-${state}`)}>
          <FaceView face={card.face} />
          <AnimatePresence>
            {state === 'matched' && (
              <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-mint text-white grid place-items-center shadow">
                <Check size={18} strokeWidth={3.2} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </motion.button>
  )
}

function Grid({ cols, children, big }: { cols: number; children: ReactNode; big?: boolean }) {
  return (
    <div className={cx('grid mx-auto w-full', big ? 'gap-3' : 'gap-2.5')} style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, maxWidth: cols <= 2 ? 360 : cols === 3 ? 480 : 560 }}>
      {children}
    </div>
  )
}

/** Calm countdown shown while cards are face-up. */
function RememberBar({ seconds, left, onReady }: { seconds: number; left: number; onReady: () => void }) {
  const { t } = useT()
  return (
    <div className="card p-4 mb-4 bg-sun-soft/60">
      <div className="flex items-center gap-3">
        <div className="w-12 h-12 rounded-2xl bg-sun text-[#5a3f00] grid place-items-center font-display text-2xl font-semibold shrink-0">{Math.max(left, 0)}</div>
        <div className="flex-1 min-w-0 font-extrabold text-lg leading-tight">{t('games.remember')}</div>
      </div>
      <div className="flex items-center gap-3 mt-3">
        <div className="h-2.5 flex-1 rounded-full bg-surface overflow-hidden">
          <motion.div className="h-full rounded-full bg-sun" initial={{ width: '100%' }} animate={{ width: '0%' }} transition={{ duration: seconds, ease: 'linear' }} />
        </div>
        <Button size="sm" variant="surface" icon={Check} onClick={onReady} className="shrink-0">
          {t('games.ready')}
        </Button>
      </div>
    </div>
  )
}

function useCountdown(active: boolean, seconds: number, onEnd: () => void) {
  const [left, setLeft] = useState(seconds)
  const endRef = useRef(onEnd)
  endRef.current = onEnd
  useEffect(() => {
    if (active) setLeft(seconds)
  }, [active, seconds])
  useEffect(() => {
    if (!active) return
    if (left <= 0) {
      endRef.current()
      return
    }
    const id = setTimeout(() => setLeft((l) => l - 1), 1000)
    return () => clearTimeout(id)
  }, [active, left])
  return { left, skip: () => setLeft(0) }
}

function Stars({ n }: { n: number }) {
  return (
    <div className="flex justify-center gap-2">
      {[0, 1, 2].map((i) => (
        <motion.div key={i} initial={{ scale: 0, rotate: -40 }} animate={{ scale: 1, rotate: 0 }} transition={{ delay: 0.25 + i * 0.15, type: 'spring', stiffness: 300, damping: 14 }}>
          <Star size={44} className={i < n ? 'text-sun' : 'text-line'} fill="currentColor" strokeWidth={1.5} />
        </motion.div>
      ))}
    </div>
  )
}

function Finish({ body, stars, note, onAgain }: { body: string; stars: number; note?: string | null; onAgain: () => void }) {
  const { t } = useT()
  const nav = useNavigate()
  const { user } = useAuth()
  const name = useDisplayName()
  const { say } = useSpeaker()
  const title = t('games.doneTitle', { name })
  useEffect(() => {
    say(`${title} ${body}`)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="card p-6 flex flex-col items-center text-center gap-3 mt-2 relative overflow-hidden">
      <Confetti />
      <Helper prefs={user!.prefs} state="celebrating" size={130} />
      <div className="font-display text-[1.7rem] font-semibold leading-tight">{title}</div>
      <Stars n={stars} />
      <p className="text-lg font-bold text-ink-2">{body}</p>
      {note && <Chip tone="sun">🏆 {note}</Chip>}
      <div className="flex flex-col sm:flex-row gap-3 w-full mt-2">
        <Button size="lg" full icon={RotateCcw} onClick={onAgain}>
          {t('games.again')}
        </Button>
        <Button size="lg" variant="outline" full onClick={() => nav('/p/games')}>
          {t('games.otherGames')}
        </Button>
      </div>
    </motion.div>
  )
}

function Confetti() {
  const bits = useMemo(
    () =>
      Array.from({ length: 18 }, (_, i) => ({
        x: rand(100),
        d: 0.1 + Math.random() * 0.6,
        c: ['var(--sun)', 'var(--mint)', 'var(--lavender)', 'var(--peach)', 'var(--sky)'][i % 5],
        r: rand(360),
      })),
    [],
  )
  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden>
      {bits.map((b, i) => (
        <motion.span
          key={i}
          className="absolute top-0 w-2.5 h-4 rounded-sm"
          style={{ left: `${b.x}%`, background: b.c }}
          initial={{ y: -20, rotate: b.r, opacity: 1 }}
          animate={{ y: 420, rotate: b.r + 360, opacity: 0 }}
          transition={{ duration: 2.4, delay: b.d, ease: 'easeIn' }}
        />
      ))}
    </div>
  )
}

function LevelPicker({ value, onChange, counts }: { value: Level; onChange: (l: Level) => void; counts: Record<Level, number> }) {
  const { t } = useT()
  return (
    <div>
      <div className="text-sm font-extrabold text-muted uppercase tracking-wide mb-2 px-1">{t('games.level')}</div>
      <Segmented
        size="lg"
        value={value}
        onChange={onChange}
        options={(['easy', 'medium', 'hard'] as Level[]).map((l) => ({
          value: l,
          label: (
            <span className="flex flex-col leading-none gap-1">
              <span>{t(`games.${l}`)}</span>
              <span className="text-[0.72rem] font-bold opacity-70">{t('games.cards', { n: counts[l] })}</span>
            </span>
          ),
        }))}
      />
    </div>
  )
}

function Toast({ text }: { text: string | null }) {
  return (
    <div className="h-12 flex items-center justify-center">
      <AnimatePresence>
        {text && (
          <motion.div key={text + Math.random()} initial={{ opacity: 0, y: 8, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0 }}>
            <Chip tone="mint">
              <Sparkles size={16} /> {text}
            </Chip>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// =====================================================================
// 1) Find the pair
// =====================================================================
const PAIR_LEVELS: Record<Level, { pairs: number; cols: number; preview: number }> = {
  easy: { pairs: 3, cols: 3, preview: 5 },
  medium: { pairs: 4, cols: 4, preview: 6 },
  hard: { pairs: 6, cols: 4, preview: 8 },
}

function buildPairs(theme: ThemeKey, pairs: number, members: Member[], t: (k: string) => string): GCard[] {
  let uid = 0
  const out: GCard[] = []
  if (theme === 'family') {
    for (const m of shuffle(members.filter((x) => x.photo)).slice(0, pairs)) {
      const sub = t(`rel.${m.relation}`)
      out.push({ uid: uid++, key: m.id, face: { kind: 'photo', src: m.photo!, name: m.name }, label: m.name })
      out.push({ uid: uid++, key: m.id, face: { kind: 'name', name: m.name, sub: sub === `rel.${m.relation}` ? '' : sub }, label: m.name })
    }
  } else {
    for (const e of shuffle(EMOJI[theme]).slice(0, pairs)) {
      out.push({ uid: uid++, key: e, face: { kind: 'emoji', emoji: e }, label: e })
      out.push({ uid: uid++, key: e, face: { kind: 'emoji', emoji: e }, label: e })
    }
  }
  return shuffle(out)
}

function PairsGame() {
  const { t } = useT()
  const big = useBig()
  const fam = useFamily()
  const withPhotos = (fam.data?.members || []).filter((m) => m.photo)
  const familyOk = withPhotos.length >= 2
  const { later, clear } = useTimers()

  const [level, setLevel] = useState<Level>(useDefaultLevel())
  const [theme, setTheme] = useState<ThemeKey>('fruits')
  const [phase, setPhase] = useState<'setup' | 'preview' | 'play' | 'done'>('setup')
  const [cards, setCards] = useState<GCard[]>([])
  const [open, setOpen] = useState<number[]>([])
  const [matched, setMatched] = useState<string[]>([])
  const [wrong, setWrong] = useState<number[]>([])
  const [moves, setMoves] = useState(0)
  const [busy, setBusy] = useState(false)
  const [peek, setPeek] = useState(false)
  const [hints, setHints] = useState(2)
  const [toast, setToast] = useState<string | null>(null)
  const [best, setBest] = useState<number | null>(null)

  const cfg = PAIR_LEVELS[level]
  // Family photos are limited by how many members have a photo.
  const pairCount = theme === 'family' ? Math.min(cfg.pairs, withPhotos.length) : cfg.pairs
  const total = cards.length / 2
  const cd = useCountdown(phase === 'preview', cfg.preview, () => setPhase('play'))

  const start = () => {
    clear()
    setCards(buildPairs(theme, pairCount, withPhotos, t))
    setOpen([])
    setMatched([])
    setWrong([])
    setMoves(0)
    setBusy(false)
    setPeek(false)
    setHints(2)
    setToast(null)
    setPhase('preview')
  }

  const tap = (c: GCard) => {
    if (phase !== 'play' || busy || peek || open.includes(c.uid) || matched.includes(c.key)) return
    const next = [...open, c.uid]
    setOpen(next)
    if (next.length < 2) return
    setMoves((m) => m + 1)
    setBusy(true)
    const [a, b] = next.map((u) => cards.find((x) => x.uid === u)!)
    if (a.key === b.key) {
      const nm = [...matched, a.key]
      later(() => {
        setMatched(nm)
        setOpen([])
        setBusy(false)
        setToast(t('games.match'))
      }, 420)
      later(() => setToast(null), 1600)
      if (nm.length === total) {
        later(() => {
          const mv = moves + 1
          const key = `pairs.${level}.${theme === 'family' ? 'family' : 'emoji'}`
          const prev = record.get(key)
          if (prev == null || mv < prev) record.set(key, mv)
          setBest(prev == null ? mv : Math.min(prev, mv))
          setPhase('done')
        }, 1300)
      }
    } else {
      later(() => setWrong(next), 500)
      later(() => {
        setOpen([])
        setWrong([])
        setBusy(false)
      }, 1300)
    }
  }

  const doPeek = () => {
    if (hints <= 0 || busy || phase !== 'play') return
    setHints((h) => h - 1)
    setPeek(true)
    later(() => setPeek(false), 1500)
  }

  const stars = moves <= total * 1.5 ? 3 : moves <= total * 2.5 ? 2 : 1

  if (phase === 'setup')
    return (
      <div className="max-w-xl mx-auto px-4 pb-8">
        <GameTop title={t('games.pairs')} />
        <p className="text-muted text-lg mb-4 px-1">{t('games.pairsDesc')}</p>
        <div className="flex flex-col gap-5">
          <LevelPicker value={level} onChange={setLevel} counts={{ easy: 6, medium: 8, hard: 12 }} />
          <div>
            <div className="text-sm font-extrabold text-muted uppercase tracking-wide mb-2 px-1">{t('games.theme')}</div>
            <div className="grid grid-cols-2 gap-3">
              {(['fruits', 'animals', 'home', 'family'] as ThemeKey[]).map((k) => {
                const disabled = k === 'family' && !familyOk
                const active = theme === k
                return (
                  <motion.button
                    key={k}
                    whileTap={disabled ? undefined : { scale: 0.97 }}
                    disabled={disabled}
                    onClick={() => setTheme(k)}
                    className={cx('card p-3 flex items-center gap-3 text-left transition-colors', active && '!border-primary bg-primary-soft', disabled && 'opacity-50')}
                    style={active ? { boxShadow: 'var(--ring)' } : undefined}
                  >
                    {k === 'family' ? (
                      <div className="flex -space-x-3 shrink-0">
                        {withPhotos.slice(0, 2).map((m) => (
                          <Avatar key={m.id} src={m.photo} name={m.name} size={40} className="ring-2 ring-[var(--surface)]" />
                        ))}
                        {!withPhotos.length && <div className="w-10 h-10 rounded-full bg-lavender-soft grid place-items-center text-xl">👨‍👩‍👧</div>}
                      </div>
                    ) : (
                      <div className="w-11 h-11 rounded-xl bg-surface hairline grid place-items-center text-2xl shrink-0">{THEME_ICON[k]}</div>
                    )}
                    <div className={cx('font-extrabold leading-tight', big ? 'text-lg' : '')}>{t(`games.themes.${k}`)}</div>
                  </motion.button>
                )
              })}
            </div>
            {!familyOk && !fam.isLoading && <div className="text-sm text-muted mt-2 px-1">{t('games.familyNeedPhotos')}</div>}
          </div>
          <Button size="xl" full icon={Play} onClick={start}>
            {t('games.start')}
          </Button>
        </div>
      </div>
    )

  return (
    <div className="max-w-2xl mx-auto px-4 pb-8">
      <GameTop
        title={t('games.pairs')}
        right={
          phase === 'play' && (
            <Button size="sm" variant="soft" icon={Eye} onClick={doPeek} disabled={hints <= 0 || busy}>
              {hints}
            </Button>
          )
        }
      />
      {phase === 'done' ? (
        <Finish body={t('games.doneBody', { moves })} stars={stars} note={best != null ? t('games.best', { n: best }) : null} onAgain={start} />
      ) : (
        <>
          {phase === 'preview' ? (
            <RememberBar seconds={cfg.preview} left={cd.left} onReady={cd.skip} />
          ) : (
            <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
              <Chip tone="primary">{t('games.pairsFound', { n: matched.length, total })}</Chip>
              <Chip>{t('games.moves', { n: moves })}</Chip>
            </div>
          )}
          {phase === 'play' && <Toast text={toast} />}
          <Grid cols={theme === 'family' && pairCount <= 3 ? Math.min(cfg.cols, 3) : cfg.cols} big={big}>
            {cards.map((c) => {
              const isMatched = matched.includes(c.key)
              const up = phase === 'preview' || peek || isMatched || open.includes(c.uid)
              return <FlipCard key={c.uid} card={c} up={up} state={isMatched ? 'matched' : wrong.includes(c.uid) ? 'wrong' : undefined} onClick={() => tap(c)} disabled={phase !== 'play' || isMatched} />
            })}
          </Grid>
        </>
      )}
    </div>
  )
}

// =====================================================================
// 2) Where was it?
// =====================================================================
const WHERE_LEVELS: Record<Level, { n: number; cols: number; preview: number }> = {
  easy: { n: 4, cols: 2, preview: 4 },
  medium: { n: 6, cols: 3, preview: 5 },
  hard: { n: 9, cols: 3, preview: 6 },
}
const WHERE_ROUNDS = 5

function WhereGame() {
  const { t } = useT()
  const big = useBig()
  const { later, clear } = useTimers()
  const [level, setLevel] = useState<Level>(useDefaultLevel())
  const [phase, setPhase] = useState<'setup' | 'preview' | 'ask' | 'reveal' | 'done'>('setup')
  const [round, setRound] = useState(1)
  const [score, setScore] = useState(0)
  const [cards, setCards] = useState<GCard[]>([])
  const [target, setTarget] = useState<number>(-1)
  const [picked, setPicked] = useState<number>(-1)
  const [best, setBest] = useState<number | null>(null)
  const cfg = WHERE_LEVELS[level]
  const cd = useCountdown(phase === 'preview', cfg.preview, () => setPhase('ask'))

  const deal = () => {
    const pool = EMOJI[(['fruits', 'animals', 'home'] as const)[rand(3)]]
    const cs = shuffle(pool)
      .slice(0, cfg.n)
      .map((e, i) => ({ uid: i, key: e, face: { kind: 'emoji' as const, emoji: e }, label: e }))
    setCards(cs)
    setTarget(rand(cs.length))
    setPicked(-1)
    setPhase('preview')
  }
  const start = () => {
    clear()
    setRound(1)
    setScore(0)
    deal()
  }
  const tap = (c: GCard) => {
    if (phase !== 'ask') return
    setPicked(c.uid)
    if (c.uid === target) setScore((s) => s + 1)
    setPhase('reveal')
  }
  const next = () => {
    if (round >= WHERE_ROUNDS) {
      const final = score
      const key = `where.${level}`
      const prev = record.get(key)
      if (prev == null || final > prev) record.set(key, final)
      setBest(prev == null ? final : Math.max(prev, final))
      setPhase('done')
      return
    }
    setRound((r) => r + 1)
    deal()
  }
  // Auto-advance after a correct answer; wait for a tap after a mistake so it can be seen calmly.
  useEffect(() => {
    if (phase === 'reveal' && picked === target) later(next, 1600)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase])

  const correct = picked === target
  const tc = cards[target]

  if (phase === 'setup')
    return (
      <div className="max-w-xl mx-auto px-4 pb-8">
        <GameTop title={t('games.where')} />
        <p className="text-muted text-lg mb-4 px-1">{t('games.whereDesc')}</p>
        <div className="card p-5 mb-5 flex items-center justify-center gap-3">
          {['🍎', '🐱', '🫖'].map((e, i) => (
            <motion.div key={e} animate={{ rotateY: [0, 180, 180, 0] }} transition={{ duration: 3, repeat: Infinity, delay: i * 0.3, times: [0, 0.2, 0.7, 0.9] }} className="w-16 h-20 rounded-2xl bg-surface hairline grid place-items-center text-4xl shadow-soft">
              {e}
            </motion.div>
          ))}
        </div>
        <div className="flex flex-col gap-5">
          <LevelPicker value={level} onChange={setLevel} counts={{ easy: 4, medium: 6, hard: 9 }} />
          <Button size="xl" full icon={Play} onClick={start}>
            {t('games.start')}
          </Button>
        </div>
      </div>
    )

  return (
    <div className="max-w-2xl mx-auto px-4 pb-8">
      <GameTop title={t('games.where')} right={phase !== 'done' && <Chip tone="sky">{t('games.round', { n: round, total: WHERE_ROUNDS })}</Chip>} />
      {phase === 'done' ? (
        <Finish
          body={t('games.whereDone', { n: score, total: WHERE_ROUNDS })}
          stars={score >= WHERE_ROUNDS ? 3 : score >= WHERE_ROUNDS - 2 ? 2 : 1}
          note={best != null ? `${best} / ${WHERE_ROUNDS}` : null}
          onAgain={start}
        />
      ) : (
        <>
          {phase === 'preview' ? (
            <RememberBar seconds={cfg.preview} left={cd.left} onReady={cd.skip} />
          ) : (
            <motion.div key={round} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className={cx('card p-4 mb-4 flex items-center gap-4', phase === 'reveal' && (correct ? 'bg-mint-soft' : 'bg-sun-soft/70'))}>
              <div className="w-16 h-20 rounded-2xl bg-surface hairline grid place-items-center text-[2.6rem] shrink-0 shadow-soft">{tc?.face.kind === 'emoji' ? tc.face.emoji : ''}</div>
              <div className="flex-1 min-w-0">
                <div className={cx('font-extrabold leading-tight', big ? 'text-xl' : 'text-lg')}>{phase === 'ask' ? t('games.whereQ') : correct ? t('games.correct') : t('games.wasHere')}</div>
                {phase === 'ask' && <div className="text-muted font-bold">{t('games.calm')}</div>}
              </div>
            </motion.div>
          )}
          <Grid cols={cfg.cols} big={big}>
            {cards.map((c) => {
              const up = phase === 'preview' || (phase === 'reveal' && (c.uid === target || c.uid === picked))
              const st: CardState = phase === 'reveal' ? (c.uid === target ? (correct ? 'matched' : 'target') : c.uid === picked ? 'wrong' : undefined) : undefined
              return <FlipCard key={`${round}-${c.uid}`} card={c} up={up} state={st} onClick={() => tap(c)} disabled={phase !== 'ask'} />
            })}
          </Grid>
          {phase === 'reveal' && !correct && (
            <Button size="lg" full onClick={next} icon={ChevronRight} className="mt-4">
              {t('games.next')}
            </Button>
          )}
          <div className="flex justify-center gap-2 mt-5" aria-hidden>
            {Array.from({ length: WHERE_ROUNDS }, (_, i) => (
              <div key={i} className={cx('h-2.5 rounded-full transition-all', i < round - 1 || (i === round - 1 && phase === 'reveal') ? 'w-8 bg-primary' : i === round - 1 ? 'w-8 bg-primary-soft' : 'w-2.5 bg-line')} />
            ))}
          </div>
        </>
      )}
    </div>
  )
}

// =====================================================================
// 3) Repeat the order
// =====================================================================
const ORDER_TILES: { emoji: string; tone: Tone; strong: string }[] = [
  { emoji: '☀️', tone: 'sun', strong: 'var(--sun)' },
  { emoji: '🌙', tone: 'lavender', strong: 'var(--lavender)' },
  { emoji: '🌸', tone: 'peach', strong: 'var(--peach)' },
  { emoji: '🍀', tone: 'mint', strong: 'var(--mint)' },
]

function OrderGame() {
  const { t } = useT()
  const big = useBig()
  const { later, clear } = useTimers()
  const [phase, setPhase] = useState<'intro' | 'watch' | 'input' | 'oops' | 'done'>('intro')
  const [seq, setSeq] = useState<number[]>([])
  const [step, setStep] = useState(0)
  const [lit, setLit] = useState<number | null>(null)
  const [lives, setLives] = useState(2)
  const [result, setResult] = useState(0)
  const [best, setBest] = useState<number | null>(record.get('order'))
  const [toast, setToast] = useState<string | null>(null)

  const play = useCallback(
    (s: number[]) => {
      setPhase('watch')
      setStep(0)
      setLit(null)
      const gap = 950
      s.forEach((tile, i) => {
        later(() => setLit(tile), 600 + i * gap)
        later(() => setLit(null), 600 + i * gap + 600)
      })
      later(() => setPhase('input'), 600 + s.length * gap)
    },
    [later],
  )

  const start = () => {
    clear()
    setLives(2)
    setToast(null)
    const s = [rand(4), rand(4)]
    setSeq(s)
    play(s)
  }

  const finish = (len: number) => {
    setResult(len)
    const prev = record.get('order')
    if (prev == null || len > prev) record.set('order', len)
    setBest(prev == null ? len : Math.max(prev, len))
    setPhase('done')
  }

  const tap = (i: number) => {
    if (phase !== 'input') return
    setLit(i)
    later(() => setLit((x) => (x === i ? null : x)), 260)
    if (seq[step] === i) {
      if (step + 1 === seq.length) {
        setPhase('watch')
        setToast(t('games.correct'))
        later(() => setToast(null), 1200)
        const s = [...seq, rand(4)]
        later(() => {
          setSeq(s)
          play(s)
        }, 900)
      } else setStep(step + 1)
    } else {
      const lv = lives - 1
      setLives(lv)
      if (lv > 0) {
        setPhase('oops')
        later(() => play(seq), 1600)
      } else later(() => finish(Math.max(seq.length - 1, 1)), 500)
    }
  }

  return (
    <div className="max-w-xl mx-auto px-4 pb-8">
      <GameTop title={t('games.order')} right={phase !== 'intro' && phase !== 'done' && <Chip tone="peach">{t('games.orderLevel', { n: seq.length })}</Chip>} />
      {phase === 'intro' ? (
        <>
          <p className="text-muted text-lg mb-4 px-1">{t('games.orderDesc')}</p>
          {best != null && (
            <div className="mb-4">
              <Chip tone="sun">🏆 {t('games.orderBest', { n: best })}</Chip>
            </div>
          )}
          <OrderBoard lit={null} demo big={big} onTap={() => {}} />
          <Button size="xl" full icon={Play} onClick={start} className="mt-6">
            {t('games.start')}
          </Button>
        </>
      ) : phase === 'done' ? (
        <Finish body={t('games.orderDone', { n: result })} stars={result >= 6 ? 3 : result >= 4 ? 2 : 1} note={best != null ? t('games.orderBest', { n: best }) : null} onAgain={start} />
      ) : (
        <>
          <div className={cx('card p-4 mb-2 flex items-center gap-3', phase === 'oops' ? 'bg-sun-soft/70' : phase === 'input' ? 'bg-primary-soft' : 'bg-surface')}>
            <div className="text-3xl">{phase === 'watch' ? '👀' : phase === 'input' ? '👆' : '🤗'}</div>
            <div className={cx('flex-1 font-extrabold leading-tight', big ? 'text-xl' : 'text-lg')}>
              {phase === 'watch' ? t('games.watch') : phase === 'input' ? t('games.yourTurn') : t('games.orderOops')}
            </div>
            {phase === 'input' && (
              <div className="flex gap-1.5">
                {seq.map((_, i) => (
                  <div key={i} className={cx('w-2.5 h-2.5 rounded-full', i < step ? 'bg-primary' : 'bg-surface')} />
                ))}
              </div>
            )}
          </div>
          <Toast text={toast} />
          <OrderBoard lit={lit} big={big} onTap={tap} disabled={phase !== 'input'} />
        </>
      )}
    </div>
  )
}

function OrderBoard({ lit, onTap, disabled, demo, big }: { lit: number | null; onTap: (i: number) => void; disabled?: boolean; demo?: boolean; big?: boolean }) {
  return (
    <div className={cx('grid grid-cols-2 mx-auto', big ? 'gap-4' : 'gap-3')} style={{ maxWidth: 400 }}>
      {ORDER_TILES.map((tile, i) => {
        const on = lit === i
        return (
          <motion.button
            key={i}
            type="button"
            disabled={disabled || demo}
            onClick={() => onTap(i)}
            whileTap={disabled ? undefined : { scale: 0.94 }}
            animate={demo ? { y: [0, -6, 0] } : { scale: on ? 1.06 : 1 }}
            transition={demo ? { duration: 1.6, repeat: Infinity, delay: i * 0.2 } : { type: 'spring', stiffness: 400, damping: 18 }}
            className="aspect-[4/5] rounded-[26px] grid place-items-center relative overflow-hidden"
            style={{
              background: on ? tile.strong : TONES[tile.tone].bg,
              boxShadow: on ? `0 0 0 5px color-mix(in oklab, ${tile.strong} 40%, transparent), 0 18px 40px -12px ${tile.strong}` : 'var(--shadow)',
              border: 'var(--border-w) solid var(--line)',
              transition: 'background 0.18s, box-shadow 0.18s',
            }}
          >
            <span style={{ fontSize: big ? '4rem' : '3.4rem', filter: on ? 'drop-shadow(0 4px 10px rgba(0,0,0,0.2))' : 'none' }}>{tile.emoji}</span>
          </motion.button>
        )
      })}
    </div>
  )
}
