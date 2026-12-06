export type Role = 'person' | 'caregiver'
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
}
export type User = {
  id: string
  email: string
  role: Role
  name: string
  phone: string | null
  photo: string | null
  relation: string | null
  language: 'kk' | 'ru' | 'en'
  timezone: string
  isDemo: boolean
  profile: {
    preferredAddress: string | null
    birthDate: string | null
    about: string | null
    habits: string[]
    hobbies: string[]
    trustedContactName: string | null
    trustedContactPhone: string | null
    onboardingDone: boolean
    questionnaire: any
  } | null
  prefs: Prefs
}
export type Task = {
  id: string
  title: string
  description: string | null
  category: string
  priority: string
  time: string
  startDate: string
  recurrence: 'none' | 'daily' | 'weekly'
  weekdays: number[]
  photo: string | null
  voiceReminder: boolean
  repeatIntervalMin: number | null
  maxRepeats: number | null
  escalate: boolean
  routineId: string | null
  createdBy: string | null
  createdByName: string | null
}
export type Occurrence = {
  id: string
  taskId: string
  scheduledAt: number
  localDate: string
  status: string
  attempts: number
  snoozes: number
  escalatedAt: number | null
  confirmedAt: number | null
  confirmedByName: string | null
  confirmSource: string | null
  virtual?: boolean
  task: Task
}
export type Member = {
  id: string
  name: string
  relation: string
  description: string | null
  importantInfo: string | null
  phone: string | null
  photo: string | null
  voiceUrl: string | null
  voiceNote: string | null
  nextEvent?: Ev | null
}
export type Ev = {
  id: string
  title: string
  description: string | null
  kind: string
  startsAt: number
  endsAt: number | null
  location: string | null
  participants: string[]
  host: Member | null
  status: 'planned' | 'confirmed' | 'cancelled'
  remindBeforeMin: number
}
export type Memory = {
  id: string
  title: string
  description: string | null
  dateLabel: string | null
  dateSort: string | null
  photo: string | null
  audioUrl: string | null
  participants: string[]
  confirmed: boolean
}
export type Today = {
  date: string
  timezone: string
  now: number
  occurrences: Occurrence[]
  events: Ev[]
  upcoming: Ev[]
  counts: { total: number; done: number; open: number; attention: number }
}
export type Routine = { id: string; title: string; icon: string; steps: { id: string; idx: number; text: string; photo?: string | null }[] }
