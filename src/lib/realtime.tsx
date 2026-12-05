import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { session } from './api'
import { useAuth } from './auth'

const TOPIC_KEYS: Record<string, string[]> = {
  today: ['today', 'calendar', 'insights', 'occurrence'],
  calendar: ['calendar'],
  events: ['today', 'calendar', 'events', 'event'],
  tasks: ['tasks', 'calendar'],
  family: ['family', 'member'],
  memories: ['memories', 'member'],
  activity: ['activity', 'insights'],
  notifications: ['notifications', 'notes'],
  help: ['help'],
  connections: ['connections'],
  smarthome: ['smarthome'],
  routines: ['routines', 'routine'],
}

export type LiveNotification = { id: string; type: string; title: string; body: string; url: string; data: any }
type Ctx = { connected: boolean; last: LiveNotification | null; reminderId: string | null; openReminder: (id: string | null) => void }
const RtCtx = createContext<Ctx>({ connected: false, last: null, reminderId: null, openReminder: () => {} })

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { user, refresh } = useAuth()
  const qc = useQueryClient()
  const [connected, setConnected] = useState(false)
  const [last, setLast] = useState<LiveNotification | null>(null)
  const [reminderId, setReminderId] = useState<string | null>(null)
  const refreshRef = useRef(refresh)
  refreshRef.current = refresh

  useEffect(() => {
    if (!user || !session.token) return
    let es: EventSource | null = null
    let retry: number | undefined
    let alive = true
    let lastSeen = Date.now()
    const seen = () => (lastSeen = Date.now())
    const connect = () => {
      lastSeen = Date.now()
      es = new EventSource(`/api/stream?token=${encodeURIComponent(session.token || '')}`)
      es.addEventListener('hello', () => {
        seen()
        setConnected(true)
        qc.invalidateQueries()
      })
      es.addEventListener('ping', seen)
      es.addEventListener('change', (e) => {
        seen()
        const d = JSON.parse((e as MessageEvent).data)
        const keys = new Set<string>()
        for (const t of d.topics || []) for (const k of TOPIC_KEYS[t] || [t]) keys.add(k)
        keys.forEach((k) => qc.invalidateQueries({ queryKey: [k] }))
        if ((d.topics || []).some((t: string) => t === 'prefs' || t === 'person' || t === 'connections')) {
          refreshRef.current()
          qc.invalidateQueries({ queryKey: ['prefs'] })
          qc.invalidateQueries({ queryKey: ['person'] })
        }
      })
      es.addEventListener('notification', (e) => {
        seen()
        const n = JSON.parse((e as MessageEvent).data) as LiveNotification
        setLast(n)
        qc.invalidateQueries({ queryKey: ['notifications'] })
        if (n.type === 'family_note') qc.invalidateQueries({ queryKey: ['notes'] })
        if (user.role === 'person' && n.type === 'reminder' && n.data?.occurrenceId) {
          if (n.data.attempt) {
            try { sessionStorage.setItem(`esim.shown.${n.data.occurrenceId}.${n.data.attempt}`, '1') } catch {}
          }
          setReminderId(n.data.occurrenceId)
        }
      })
      es.onerror = () => {
        setConnected(false)
        es?.close()
        if (alive) retry = window.setTimeout(connect, 4000)
      }
    }
    connect()
    // Watchdog: a silently dead stream (server restart behind a proxy) is re-opened.
    const watchdog = window.setInterval(() => {
      if (Date.now() - lastSeen > 40_000) {
        es?.close()
        setConnected(false)
        connect()
      }
    }, 10_000)
    // Messages from the service worker (notification click while app open)
    const onMsg = (e: MessageEvent) => {
      if (user.role === 'person' && e.data?.occurrenceId && (e.data.type === 'open-reminder' || (e.data.type === 'push' && e.data.kind === 'reminder'))) setReminderId(e.data.occurrenceId)
      if (e.data?.type === 'action-done') qc.invalidateQueries({ queryKey: ['today'] })
    }
    navigator.serviceWorker?.addEventListener('message', onMsg)
    const onVis = () => {
      if (document.visibilityState === 'visible') qc.invalidateQueries()
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      alive = false
      clearInterval(watchdog)
      es?.close()
      clearTimeout(retry)
      navigator.serviceWorker?.removeEventListener('message', onMsg)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [user?.id, qc])

  return <RtCtx.Provider value={{ connected, last, reminderId, openReminder: setReminderId }}>{children}</RtCtx.Provider>
}

export const useRealtime = () => useContext(RtCtx)
