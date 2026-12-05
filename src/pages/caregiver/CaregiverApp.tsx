import { NavLink, Route, Routes, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { LayoutDashboard, CalendarDays, Users, Bell, Activity, SlidersHorizontal, Home as HomeIcon, Settings, MoreHorizontal, Wifi, WifiOff } from 'lucide-react'
import { useState } from 'react'
import { useT } from '../../i18n'
import { useAuth } from '../../lib/auth'
import { api, session } from '../../lib/api'
import { useRealtime } from '../../lib/realtime'
import { Logo } from '../../components/Logo'
import { Avatar } from '../../components/People'
import { Sheet, cx, DemoBadge, Skeleton, LangSwitch } from '../../components/ui'
import { CodeConnect } from '../auth/CaregiverOnboarding'
import { Overview } from './Overview'
import { CalendarPage } from './Calendar'
import { FamilyAdmin } from './FamilyAdmin'
import { Inbox, ActivityPage } from './Inbox'
import { SupportPage } from './Support'
import { SmartHome } from './SmartHome'
import { SettingsPage } from './Settings'
import type { User } from '../../lib/types'

const NAV = [
  { key: 'overview', to: '/c/overview', icon: LayoutDashboard },
  { key: 'calendar', to: '/c/calendar', icon: CalendarDays },
  { key: 'family', to: '/c/family', icon: Users },
  { key: 'notifications', to: '/c/notifications', icon: Bell },
  { key: 'activity', to: '/c/activity', icon: Activity },
  { key: 'support', to: '/c/support', icon: SlidersHorizontal },
  { key: 'smarthome', to: '/c/home', icon: HomeIcon },
  { key: 'settings', to: '/c/settings', icon: Settings },
] as const

export function usePerson() {
  return useQuery<{ person: User }>({ queryKey: ['person', session.personId], queryFn: () => api('/person'), retry: false })
}

export default function CaregiverApp() {
  const { t } = useT()
  const { user } = useAuth()
  const loc = useLocation()
  const nav = useNavigate()
  const { connected } = useRealtime()
  const conns = useQuery({ queryKey: ['connections'], queryFn: () => api('/connections') })
  const person = usePerson()
  const unread = useQuery({ queryKey: ['notifications'], queryFn: () => api('/notifications') })
  const [more, setMore] = useState(false)
  const active = (conns.data?.connections || []).filter((c: any) => c.status === 'active')
  const pending = (conns.data?.connections || []).filter((c: any) => c.status === 'pending')
  const unreadN = (unread.data?.notifications || []).filter((n: any) => !n.readAt).length
  const p = person.data?.person

  if (conns.isLoading) return <div className="p-6"><Skeleton className="h-40" /></div>
  if (!active.length)
    return (
      <div className="min-h-dvh bg-bg">
        <div className="max-w-lg mx-auto px-5 pt-safe">
          <header className="flex items-center justify-between py-4">
            <Logo />
            <LangSwitch compact />
          </header>
          <h1 className="font-display text-2xl font-semibold mt-2 mb-4">{t('cg.hello', { name: user!.name })}</h1>
          {pending.length ? (
            <div className="card p-6 text-center">
              <div className="text-xl font-extrabold">{t('onb.waiting', { name: pending[0].other.name })}</div>
              <p className="text-muted mt-2">{t('onb.waitingBody')}</p>
            </div>
          ) : (
            <CodeConnect onConnected={() => { conns.refetch(); person.refetch() }} />
          )}
          <button className="mt-6 w-full text-center font-bold text-muted" onClick={() => nav('/c/settings')}>{t('cg.settings')}</button>
          <Routes>
            <Route path="settings" element={<SettingsPage />} />
          </Routes>
        </div>
      </div>
    )

  const mobileMain = NAV.slice(0, 4)
  return (
    <div className="min-h-dvh bg-bg lg:grid lg:grid-cols-[268px_1fr]">
      {/* sidebar (desktop) */}
      <aside className="hidden lg:flex flex-col gap-1 p-5 sticky top-0 h-dvh border-r border-line bg-surface-2">
        <div className="px-2 pb-5 pt-1">
          <Logo />
        </div>
        {p && <PersonChip p={p} active={active} />}
        <div className="h-3" />
        {NAV.map(({ key, to, icon: Icon }) => (
          <NavLink key={key} to={to} className={({ isActive }) => cx('flex items-center gap-3 px-3.5 h-12 rounded-2xl font-bold transition-colors', isActive ? 'bg-primary text-primary-ink shadow-soft' : 'text-ink-2 hover:bg-bg-2')}>
            <Icon size={20} />
            <span className="flex-1">{t(`cg.${key}`)}</span>
            {key === 'notifications' && unreadN > 0 && <span className="min-w-6 h-6 px-1.5 rounded-full bg-rose text-white text-xs font-black grid place-items-center">{unreadN}</span>}
          </NavLink>
        ))}
        <div className="mt-auto flex items-center gap-2 text-sm text-muted px-2">
          {connected ? <Wifi size={16} className="text-[#2f8a62]" /> : <WifiOff size={16} />} {connected ? 'Live' : 'Offline'}
          {user!.isDemo && <DemoBadge />}
        </div>
      </aside>

      <div className="min-w-0">
        {/* mobile header */}
        <header className="lg:hidden sticky top-0 z-30 bg-bg/90 backdrop-blur pt-safe border-b border-line">
          <div className="flex items-center gap-3 px-4 h-16">
            {p ? <PersonChip p={p} active={active} compact /> : <Logo size={28} />}
            <div className="ml-auto flex items-center gap-2">
              {user!.isDemo && <DemoBadge />}
              <span className={cx('w-2.5 h-2.5 rounded-full', connected ? 'bg-[#2f8a62]' : 'bg-line')} title={connected ? 'live' : 'offline'} />
            </div>
          </div>
        </header>
        <motion.main key={loc.pathname} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="px-4 sm:px-6 lg:px-10 py-5 lg:py-8 max-w-6xl pb-32 lg:pb-10">
          <Routes>
            <Route path="overview" element={<Overview />} />
            <Route path="calendar" element={<CalendarPage />} />
            <Route path="family" element={<FamilyAdmin />} />
            <Route path="notifications" element={<Inbox />} />
            <Route path="activity" element={<ActivityPage />} />
            <Route path="support" element={<SupportPage />} />
            <Route path="home" element={<SmartHome />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/c/overview" replace />} />
          </Routes>
        </motion.main>
      </div>

      {/* bottom nav (mobile) */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 pb-safe px-3">
        <div className="card !rounded-[26px] flex p-1.5 gap-1 shadow-lift bg-surface/95 backdrop-blur">
          {mobileMain.map(({ key, to, icon: Icon }) => (
            <NavLink key={key} to={to} className={({ isActive }) => cx('relative flex-1 h-14 flex flex-col items-center justify-center rounded-[20px] text-[0.7rem] font-extrabold', isActive ? 'bg-primary-soft text-primary' : 'text-muted')}>
              <Icon size={21} />
              <span className="truncate max-w-full px-1">{t(`cg.${key}`).split(' ')[0]}</span>
              {key === 'notifications' && unreadN > 0 && <span className="absolute top-1.5 right-1/4 w-2.5 h-2.5 rounded-full bg-rose" />}
            </NavLink>
          ))}
          <button onClick={() => setMore(true)} className="flex-1 h-14 flex flex-col items-center justify-center rounded-[20px] text-[0.7rem] font-extrabold text-muted">
            <MoreHorizontal size={21} />
            •••
          </button>
        </div>
      </nav>
      <Sheet open={more} onClose={() => setMore(false)} title={t('brand.name')}>
        <div className="grid grid-cols-2 gap-2">
          {NAV.slice(4).map(({ key, to, icon: Icon }) => (
            <button key={key} onClick={() => { setMore(false); nav(to) }} className="card p-4 flex flex-col items-start gap-2 font-extrabold">
              <Icon className="text-primary" /> {t(`cg.${key}`)}
            </button>
          ))}
        </div>
      </Sheet>
    </div>
  )
}

function PersonChip({ p, active, compact }: { p: User; active: any[]; compact?: boolean }) {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => active.length > 1 && setOpen(true)} className={cx('flex items-center gap-3 text-left', !compact && 'card p-3')}>
        <Avatar src={p.photo} name={p.name} size={compact ? 40 : 48} />
        <div className="min-w-0">
          <div className="font-extrabold leading-tight truncate">{p.name}</div>
          <div className="text-xs text-muted font-bold">{t(`modes.${p.prefs.mode}`)}</div>
        </div>
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={t('settings.connections')}>
        {active.map((c) => (
          <button key={c.id} className="w-full flex items-center gap-3 py-2" onClick={() => { session.personId = c.other.id; location.reload() }}>
            <Avatar src={c.other.photo} name={c.other.name} size={44} /> <span className="font-extrabold">{c.other.name}</span>
          </button>
        ))}
      </Sheet>
    </>
  )
}
