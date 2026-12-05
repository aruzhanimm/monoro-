import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { api } from './api'
import type { Today, Member, Memory, Routine, Ev } from './types'

/** Tiny offline cache for the most important screens (today + family). */
function cached<T>(key: string, fn: () => Promise<T>) {
  return async () => {
    try {
      const r = await fn()
      try {
        localStorage.setItem(`esim.cache.${key}`, JSON.stringify(r))
      } catch {}
      return r
    } catch (e: any) {
      if (e?.code === 'network') {
        const c = localStorage.getItem(`esim.cache.${key}`)
        if (c) return JSON.parse(c) as T
      }
      throw e
    }
  }
}

export const useToday = (date?: string) =>
  useQuery<Today>({ queryKey: ['today', date || 'now'], queryFn: cached(`today.${date || 'now'}`, () => api(`/today${date ? `?date=${date}` : ''}`)), refetchInterval: 60_000 })
export const useFamily = () => useQuery<{ members: Member[] }>({ queryKey: ['family'], queryFn: cached('family', () => api('/family')) })
export const useMember = (id?: string) => useQuery<{ member: Member; memories: Memory[] }>({ queryKey: ['member', id], queryFn: () => api(`/family/${id}`), enabled: !!id })
export const useMemories = () => useQuery<{ memories: Memory[] }>({ queryKey: ['memories'], queryFn: () => api('/memories') })
export const useRoutines = () => useQuery<{ routines: Routine[] }>({ queryKey: ['routines'], queryFn: () => api('/routines') })
export const useNotes = () => useQuery<{ notes: any[] }>({ queryKey: ['notes'], queryFn: () => api('/notes') })
export const useEvent = (id?: string) => useQuery<{ event: Ev }>({ queryKey: ['event', id], queryFn: () => api(`/events/${id}`), enabled: !!id })
export const useConnections = () => useQuery<{ connections: any[] }>({ queryKey: ['connections'], queryFn: () => api('/connections') })
export const useAssistantStatus = () => useQuery<{ ai: boolean; stt?: boolean }>({ queryKey: ['ai-status'], queryFn: () => api('/assistant/status'), staleTime: 5 * 60_000 })

export function useOccAction() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, action, time }: { id: string; action: string; time?: string }) => api(`/occurrences/${id}/${action}`, { body: { source: 'app', time } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['today'] })
      qc.invalidateQueries({ queryKey: ['occurrence'] })
      qc.invalidateQueries({ queryKey: ['calendar'] })
    },
  })
}

/** Ticking clock for the day-clock UI. */
export function useNow(ms = 15_000) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}

/** Adaptive-support signal (stored server-side only with consent). */
export function signal(type: string) {
  api('/signals', { body: { type } }).catch(() => {})
}
