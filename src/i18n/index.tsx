import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import en, { type Dict } from './en'
import ru from './ru'
import kk from './kk'

export type Lang = 'kk' | 'ru' | 'en'
export const LANGS: Lang[] = ['kk', 'ru', 'en']
const DICTS: Record<Lang, Dict> = { en, ru, kk }
export const LOCALE: Record<Lang, string> = { kk: 'kk-KZ', ru: 'ru-RU', en: 'en-GB' }

type Vars = Record<string, string | number>
type Ctx = { lang: Lang; setLang: (l: Lang) => void; t: (key: string, vars?: Vars) => string; d: Dict }
const I18nCtx = createContext<Ctx | null>(null)

function lookup(d: any, key: string): unknown {
  return key.split('.').reduce((o, k) => (o == null ? o : o[k]), d)
}

export function detectLang(): Lang {
  try {
    const s = localStorage.getItem('esim.lang') as Lang | null
    if (s && LANGS.includes(s)) return s
  } catch {}
  const n = (navigator.language || 'ru').slice(0, 2)
  return n === 'kk' ? 'kk' : n === 'en' ? 'en' : 'ru'
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(detectLang)
  const setLang = useCallback((l: Lang) => {
    setLangState(l)
    try {
      localStorage.setItem('esim.lang', l)
    } catch {}
    document.documentElement.lang = l
  }, [])
  const t = useCallback(
    (key: string, vars?: Vars) => {
      let s = lookup(DICTS[lang], key) ?? lookup(en, key)
      if (typeof s !== 'string') return key
      if (vars) for (const [k, v] of Object.entries(vars)) s = (s as string).replaceAll(`{${k}}`, String(v))
      return s as string
    },
    [lang],
  )
  const value = useMemo(() => ({ lang, setLang, t, d: DICTS[lang] }), [lang, setLang, t])
  return <I18nCtx.Provider value={value}>{children}</I18nCtx.Provider>
}

export function useT() {
  const c = useContext(I18nCtx)
  if (!c) throw new Error('I18nProvider missing')
  return c
}
