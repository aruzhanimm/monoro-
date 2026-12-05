import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api, session } from './api'
import type { User } from './types'
import { useT, LANGS, type Lang } from '../i18n'

type Ctx = {
  user: User | null
  ready: boolean
  setSession: (token: string, user: User) => void
  refresh: () => Promise<void>
  logout: () => void
  updateMe: (patch: Record<string, unknown>) => Promise<User>
}
const AuthCtx = createContext<Ctx | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(false)
  const qc = useQueryClient()
  const { setLang } = useT()

  const adopt = useCallback(
    (u: User | null) => {
      setUser(u)
      if (u && LANGS.includes(u.language as Lang)) setLang(u.language as Lang)
      try {
        if (u) localStorage.setItem('esim.user', JSON.stringify(u))
        else localStorage.removeItem('esim.user')
      } catch {}
    },
    [setLang],
  )

  const refresh = useCallback(async () => {
    if (!session.token) {
      adopt(null)
      setReady(true)
      return
    }
    try {
      const r = await api<{ user: User }>('/auth/me')
      adopt(r.user)
    } catch (e: any) {
      if (e.status === 401) {
        session.token = null
        adopt(null)
      } else {
        // offline: use cached user so the app still opens
        try {
          const c = localStorage.getItem('esim.user')
          if (c) setUser(JSON.parse(c))
        } catch {}
      }
    } finally {
      setReady(true)
    }
  }, [adopt])

  useEffect(() => {
    refresh()
    const onUnauth = () => {
      session.token = null
      adopt(null)
    }
    window.addEventListener('esim:unauthorized', onUnauth)
    return () => window.removeEventListener('esim:unauthorized', onUnauth)
  }, [refresh, adopt])

  const value = useMemo<Ctx>(
    () => ({
      user,
      ready,
      setSession: (token, u) => {
        qc.clear()
        session.token = token
        session.personId = null
        adopt(u)
      },
      refresh,
      logout: () => {
        session.token = null
        session.personId = null
        qc.clear()
        adopt(null)
      },
      updateMe: async (patch) => {
        const r = await api<{ user: User }>('/auth/me', { method: 'PATCH', body: patch })
        adopt(r.user)
        if (patch.language !== undefined) qc.invalidateQueries()
        return r.user
      },
    }),
    [user, ready, refresh, adopt, qc],
  )
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>
}

export function useAuth() {
  const c = useContext(AuthCtx)
  if (!c) throw new Error('AuthProvider missing')
  return c
}
