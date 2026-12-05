import { one, run, now, j } from './db.ts'

export type Mode = 'independent' | 'assisted' | 'supported'
export type Prefs = {
  mode: Mode
  theme: 'sage' | 'lavender' | 'peach' | 'sky' | 'contrast'
  textScale: number
  highContrast: boolean
  reduceMotion: boolean
  voiceEnabled: boolean
  autoSpeak: boolean
  voice: string
  speechRate: number
  volume: number
  mascotName: string | null
  companionName: string | null
  mascotColor: 'mint' | 'lavender' | 'peach' | 'sky' | 'sun'
  mascotAccessory: 'none' | 'scarf' | 'flower' | 'glasses' | 'cap'
  companion: 'mascot' | 'aya' | 'arman'
  sections: string[]
  stepByStep: boolean
  reminderIntervalMin: number
  reminderMaxRepeats: number
  snoozeMin: number
  escalate: boolean
  quietStart: string
  quietEnd: string
  privateNotifications: boolean
  reminderMethod: 'push_voice' | 'push' | 'family'
  adaptiveConsent: boolean
  telegramChatId?: string
}

export const DEFAULT_PREFS: Prefs = {
  mode: 'independent',
  theme: 'lavender',
  textScale: 1.2,
  highContrast: false,
  reduceMotion: false,
  voiceEnabled: true,
  autoSpeak: true,
  voice: 'coral',
  speechRate: 0.95,
  volume: 0.9,
  mascotName: null,
  companionName: null,
  mascotColor: 'mint',
  mascotAccessory: 'scarf',
  companion: 'aya',
  sections: ['home', 'day', 'family', 'profile'],
  stepByStep: false,
  reminderIntervalMin: 10,
  reminderMaxRepeats: 2,
  snoozeMin: 10,
  escalate: true,
  quietStart: '22:30',
  quietEnd: '07:00',
  privateNotifications: false,
  reminderMethod: 'push_voice',
  adaptiveConsent: false,
}

/** Mode presets are *suggestions*; every field stays individually editable afterwards. */
export const MODE_PRESETS: Record<Mode, Partial<Prefs>> = {
  independent: { mode: 'independent', textScale: 1.1, sections: ['home', 'day', 'family', 'profile'], stepByStep: false },
  assisted: { mode: 'assisted', textScale: 1.3, sections: ['home', 'family', 'profile'], stepByStep: true, speechRate: 0.88 },
  supported: { mode: 'supported', textScale: 1.4, sections: ['home'], stepByStep: true, speechRate: 0.85, reduceMotion: true },
}

const ALLOWED = new Set(Object.keys(DEFAULT_PREFS).concat(['telegramChatId']))

export function getPrefs(userId: string): Prefs {
  const r = one<{ data: string }>('SELECT data FROM preferences WHERE user_id = ?', userId)
  return { ...DEFAULT_PREFS, ...j<Partial<Prefs>>(r?.data, {}) }
}

export function sanitizePrefs(patch: Record<string, any>): Partial<Prefs> {
  const out: Record<string, any> = {}
  for (const [k, v] of Object.entries(patch || {})) {
    if (!ALLOWED.has(k)) continue
    if (k === 'textScale') out[k] = Math.min(1.8, Math.max(0.9, Number(v) || 1))
    else if (k === 'speechRate') out[k] = Math.min(1.3, Math.max(0.6, Number(v) || 1))
    else if (k === 'volume') out[k] = Math.min(1, Math.max(0, Number(v)))
    else if (k === 'reminderIntervalMin') out[k] = Math.min(240, Math.max(0.5, Number(v) || 10))
    else if (k === 'snoozeMin') out[k] = Math.min(240, Math.max(0.5, Number(v) || 10))
    else if (k === 'reminderMaxRepeats') out[k] = Math.min(5, Math.max(0, Math.round(Number(v) || 0)))
    else if (k === 'companionName') out[k] = v ? String(v).trim().slice(0, 24) : null
    else if (k === 'theme') out[k] = 'lavender'
    else if (k === 'companion') out[k] = v === 'arman' ? 'arman' : 'aya'
    else if (k === 'mascotName') out[k] = v ? String(v).slice(0, 24) : null
    else if (k === 'sections') out[k] = Array.isArray(v) ? v.filter((s) => ['home', 'day', 'family', 'memories', 'games', 'profile'].includes(s)) : DEFAULT_PREFS.sections
    else out[k] = v
  }
  if (out.sections && !out.sections.includes('home')) out.sections.unshift('home')
  return out as Partial<Prefs>
}

export function savePrefs(userId: string, patch: Partial<Prefs>, by: string) {
  const merged = { ...getPrefs(userId), ...sanitizePrefs(patch as any) }
  run(
    'INSERT INTO preferences (user_id, data, updated_at, updated_by) VALUES (?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, updated_by = excluded.updated_by',
    userId, JSON.stringify(merged), now(), by,
  )
  return merged
}
