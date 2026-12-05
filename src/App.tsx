import { lazy, Suspense, useEffect, useRef, type ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { MotionConfig } from 'framer-motion'
import { useAuth } from './lib/auth'
import { useRealtime } from './lib/realtime'
import { useApplyPrefs } from './lib/format'
import { useToast } from './components/ui'
import { syncSubscription } from './lib/push'
import { Splash } from './pages/Splash'
import { Welcome } from './pages/Welcome'
import { Login, Register } from './pages/auth/Auth'
import { ReminderTakeover } from './pages/person/Reminder'
import { useT } from './i18n'

const PersonOnboarding = lazy(() => import('./pages/auth/PersonOnboarding'))
const CaregiverOnboarding = lazy(() => import('./pages/auth/CaregiverOnboarding'))
const Join = lazy(() => import('./pages/auth/Join'))
const PersonApp = lazy(() => import('./pages/person/PersonApp'))
const CaregiverApp = lazy(() => import('./pages/caregiver/CaregiverApp'))

function Guard({ role, children }: { role: 'person' | 'caregiver'; children: ReactNode }) {
  const { user, ready } = useAuth()
  const loc = useLocation()
  if (!ready) return <Splash />
  if (!user) return <Navigate to={`/welcome?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />
  if (user.role !== role) return <Navigate to={user.role === 'person' ? '/p/home' : '/c/overview'} replace />
  if (role === 'person' && !user.profile?.onboardingDone && !loc.pathname.startsWith('/onboarding')) return <Navigate to="/onboarding" replace />
  return <>{children}</>
}

function Root() {
  const { user, ready } = useAuth()
  if (!ready) return <Splash />
  if (!user) return <Welcome />
  if (user.role === 'person') return <Navigate to={user.profile?.onboardingDone ? '/p/home' : '/onboarding'} replace />
  return <Navigate to="/c/overview" replace />
}

/** Live alerts: full-screen reminder for the person, toasts for caregivers. */
function VoiceFallbackNotice() {
  const toast = useToast()
  const { t } = useT()
  useEffect(() => {
    let shown = false
    const on = () => {
      if (shown) return
      shown = true
      toast({ title: t('errors.tts_quota'), tone: 'sun' })
    }
    window.addEventListener('esim:voice-fallback', on)
    return () => window.removeEventListener('esim:voice-fallback', on)
  }, [toast, t])
  return null
}

function LiveLayer() {
  const { user } = useAuth()
  const { last, reminderId, openReminder } = useRealtime()
  const toast = useToast()
  const nav = useNavigate()
  const loc = useLocation()
  const { t } = useT()
  const seen = useRef<string | null>(null)
  useEffect(() => {
    if (!last || seen.current === last.id || !user) return
    seen.current = last.id
    if (user.role === 'caregiver' && ['escalation', 'task_help', 'contact_help', 'contact_callback', 'contact_message', 'device_alert', 'connect_ok', 'family_note'].includes(last.type)) {
      toast({ title: last.title, body: last.body, tone: last.type === 'escalation' || last.type.includes('help') ? 'rose' : 'primary', action: { label: t('common.seeAll'), onClick: () => nav(last.url) } })
      try {
        navigator.vibrate?.([120, 60, 120])
      } catch {}
    }
    if (user.role === 'person' && ['event', 'event_soon', 'connect_request'].includes(last.type)) toast({ title: last.title, body: last.body, tone: 'sun' })
  }, [last, user, toast, nav, t])
  if (user?.role !== 'person' || !reminderId || loc.pathname.startsWith('/p/reminder')) return null
  return <ReminderTakeover occurrenceId={reminderId} onClose={() => openReminder(null)} />
}

export default function App() {
  const { user } = useAuth()
  const isPerson = user?.role === 'person'
  useApplyPrefs(user?.prefs, isPerson)
  useEffect(() => {
    if (user) syncSubscription()
  }, [user?.id])
  return (
    <MotionConfig reducedMotion={isPerson && user?.prefs.reduceMotion ? 'always' : 'user'}>
      <Suspense fallback={<Splash />}>
        <Routes>
          <Route path="/" element={<Root />} />
          <Route path="/welcome" element={<Welcome />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/join" element={<Join />} />
          <Route path="/onboarding" element={<Guard role="person"><PersonOnboarding /></Guard>} />
          <Route path="/cg-onboarding" element={<Guard role="caregiver"><CaregiverOnboarding /></Guard>} />
          <Route path="/p/*" element={<Guard role="person"><PersonApp /></Guard>} />
          <Route path="/c/*" element={<Guard role="caregiver"><CaregiverApp /></Guard>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      <LiveLayer />
      <VoiceFallbackNotice />
    </MotionConfig>
  )
}
