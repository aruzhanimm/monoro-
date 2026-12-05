import { LOCALE, type Lang } from '../i18n'
import type { Member, Prefs } from './types'
import { useEffect } from 'react'

export const tzNow = () => Intl.DateTimeFormat().resolvedOptions().timeZone

export function fmtTime(ts: number, lang: Lang, tz?: string) {
  return new Intl.DateTimeFormat(LOCALE[lang], { hour: '2-digit', minute: '2-digit', timeZone: tz }).format(ts)
}
export function fmtWeekday(ts: number, lang: Lang, tz?: string) {
  const s = new Intl.DateTimeFormat(LOCALE[lang], { weekday: 'long', timeZone: tz }).format(ts)
  return s.charAt(0).toUpperCase() + s.slice(1)
}
export function fmtDayMonth(ts: number, lang: Lang, tz?: string) {
  return new Intl.DateTimeFormat(LOCALE[lang], { day: 'numeric', month: 'long', timeZone: tz }).format(ts)
}
export function fmtFullDate(ts: number, lang: Lang, tz?: string) {
  return new Intl.DateTimeFormat(LOCALE[lang], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: tz }).format(ts)
}
export function fmtShort(ts: number, lang: Lang, tz?: string) {
  return new Intl.DateTimeFormat(LOCALE[lang], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: tz }).format(ts)
}
export function localHour(ts: number, tz?: string) {
  return Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: tz }).format(ts))
}
export function partOfDay(ts: number, tz?: string): 'morning' | 'afternoon' | 'evening' | 'night' {
  const h = localHour(ts, tz)
  return h < 5 ? 'night' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 22 ? 'evening' : 'night'
}
export function ymd(ts: number, tz?: string) {
  return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: tz }).format(ts)
}
export function addDaysYmd(date: string, n: number) {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}
export function relTime(ts: number, lang: Lang) {
  const diff = (ts - Date.now()) / 1000
  const rtf = new Intl.RelativeTimeFormat(LOCALE[lang], { numeric: 'auto' })
  const a = Math.abs(diff)
  if (a < 60) return rtf.format(Math.round(diff), 'second')
  if (a < 3600) return rtf.format(Math.round(diff / 60), 'minute')
  if (a < 86400) return rtf.format(Math.round(diff / 3600), 'hour')
  return rtf.format(Math.round(diff / 86400), 'day')
}
export function whoPhrase(m: Pick<Member, 'name' | 'relation'>, t: (k: string) => string) {
  const r = t(`relYour.${m.relation}`)
  return r && !r.startsWith('relYour') ? `${r} ${m.name}` : m.name
}

/** Applies a person's accessibility preferences to the whole document (design tokens). */
export function useApplyPrefs(prefs: Partial<Prefs> | null | undefined, enabled = true) {
  useEffect(() => {
    const el = document.documentElement
    if (!enabled || !prefs) {
      el.dataset.theme = 'sage'
      el.dataset.contrast = 'false'
      el.dataset.motion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'reduced' : 'full'
      el.style.setProperty('--scale', '1')
      return
    }
    el.dataset.theme = prefs.theme || 'sage'
    el.dataset.contrast = String(!!prefs.highContrast)
    el.dataset.motion = prefs.reduceMotion ? 'reduced' : 'full'
    el.dataset.mascot = prefs.mascotColor || 'mint'
    el.style.setProperty('--scale', String(prefs.textScale || 1))
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.setAttribute('content', getComputedStyle(el).getPropertyValue('--bg').trim() || '#f7f3ea')
  }, [enabled, prefs?.theme, prefs?.highContrast, prefs?.reduceMotion, prefs?.mascotColor, prefs?.textScale])
}
