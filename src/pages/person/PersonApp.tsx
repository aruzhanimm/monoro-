import { motion, AnimatePresence } from 'framer-motion'
import { NavLink, Route, Routes, useLocation, Navigate } from 'react-router-dom'
import { Home as HomeIcon, CalendarCheck, Users, UserRound, BookHeart, Puzzle } from 'lucide-react'
import { useEffect } from 'react'
import { useAuth } from '../../lib/auth'
import { useRealtime } from '../../lib/realtime'
import { useToday } from '../../lib/hooks'
import { useT } from '../../i18n'
import { cx, DemoBadge } from '../../components/ui'
import { Home } from './Home'
import { Day } from './Day'
import { Family, MemberPage, Memories } from './Family'
import { Assistant } from './Assistant'
import { ReminderPage } from './Reminder'
import { EventPage } from './EventPage'
import { RoutinePage } from './Routine'
import { Profile } from './Profile'
import { Games } from './Games'
import { useSpeaker } from './parts'

const NAV = {
  home: { icon: HomeIcon, to: '/p/home' },
  day: { icon: CalendarCheck, to: '/p/day' },
  family: { icon: Users, to: '/p/family' },
  memories: { icon: BookHeart, to: '/p/memories' },
  games: { icon: Puzzle, to: '/p/games' },
  profile: { icon: UserRound, to: '/p/profile' },
} as const

export default function PersonApp() {
  const { user } = useAuth()
  const { t } = useT()
  const { say } = useSpeaker()
  const loc = useLocation()
  const prefs = user!.prefs
  // Supported mode keeps profile reachable via a small gear on Home only; others get a bottom bar.
  const sections = (prefs.sections?.length ? prefs.sections : ['home']).filter((s) => s in NAV) as (keyof typeof NAV)[]
  const fullscreen = /^\/p\/(reminder|assistant|routine|games\/)/.test(loc.pathname)
  const showNav = !fullscreen && sections.length > 1
  const big = prefs.mode !== 'independent'
  usePendingReminderFallback()
  return (
    <div className="min-h-dvh bg-bg">
      {user!.isDemo && !fullscreen && (
        <div className="fixed top-2 right-3 z-40 pt-safe pointer-events-none">
          <DemoBadge />
        </div>
      )}
      <AnimatePresence mode="wait">
        <motion.div key={loc.pathname.split('/')[2]} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.22 }}>
          <Routes location={loc}>
            <Route path="home" element={<Home />} />
            <Route path="day" element={<Day />} />
            <Route path="family" element={<Family />} />
            <Route path="family/:id" element={<MemberPage />} />
            <Route path="memories" element={<Memories />} />
            <Route path="assistant" element={<Assistant />} />
            <Route path="reminder/:id" element={<ReminderPage />} />
            <Route path="event/:id" element={<EventPage />} />
            <Route path="routine/:id" element={<RoutinePage />} />
            <Route path="profile" element={<Profile />} />
            <Route path="games/*" element={<Games />} />
            <Route path="*" element={<Navigate to="/p/home" replace />} />
          </Routes>
        </motion.div>
      </AnimatePresence>
      {showNav && <div className={big ? 'h-32' : 'h-28'} />}
      {showNav && (
        <nav className="fixed bottom-0 inset-x-0 z-30 pb-safe px-3 pointer-events-none">
          <div className="max-w-xl mx-auto pointer-events-auto card !rounded-[28px] flex p-1.5 gap-1 shadow-lift bg-surface/95 backdrop-blur">
            {sections.map((s) => {
              const { icon: Icon, to } = NAV[s]
              return (
                <NavLink key={s} to={to} onClick={() => { void say(t(`nav.${s}`)) }} className={({ isActive }) => cx('flex-1 flex flex-col items-center justify-center gap-0.5 rounded-[22px] font-extrabold transition-colors', big ? 'h-20 text-[0.95rem]' : 'h-16 text-[0.8rem]', isActive ? 'bg-primary-soft text-primary' : 'text-muted')}>
                  {({ isActive }) => (
                    <>
                      <Icon size={big ? 30 : 24} strokeWidth={isActive ? 2.6 : 2.2} />
                      <span>{t(`nav.${s}`)}</span>
                    </>
                  )}
                </NavLink>
              )
            })}
          </div>
        </nav>
      )}
    </div>
  )
}

/** If a reminder fired while the stream was down (or the push was dismissed), still show it once per attempt. */
function usePendingReminderFallback() {
  const today = useToday()
  const { reminderId, openReminder } = useRealtime()
  useEffect(() => {
    if (reminderId || !today.data) return
    const o = today.data.occurrences.find((x) => x.status === 'pending' && x.attempts > 0 && Date.now() - x.scheduledAt < 2 * 3600e3)
    if (!o) return
    const key = `esim.shown.${o.id}.${o.attempts}`
    try {
      if (sessionStorage.getItem(key)) return
      sessionStorage.setItem(key, '1')
    } catch {}
    openReminder(o.id)
  }, [today.data, reminderId, openReminder])
}
