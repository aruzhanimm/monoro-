import { motion, AnimatePresence } from 'framer-motion'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, ArrowRight } from 'lucide-react'
import { AuthShell } from './Auth'
import { Button, Field, cx, useToast } from '../../components/ui'
import { Mascot } from '../../components/Mascot'
import { Companion } from '../../components/People'
import { useT, LANGS, type Lang } from '../../i18n'
import { useAuth } from '../../lib/auth'
import { useApplyPrefs } from '../../lib/format'
import type { Mode, Prefs } from '../../lib/types'

const QUESTIONS = ['q_phone', 'q_read', 'q_voice', 'q_confirm', 'q_help', 'q_speech', 'q_method'] as const
type Ans = Partial<Record<(typeof QUESTIONS)[number], 'a' | 'b' | 'c'>>

export function suggestFromAnswers(a: Ans): { mode: Mode; patch: Partial<Prefs>; score: number } {
  const pts = (k: keyof Ans) => (a[k] === 'b' ? 1 : a[k] === 'c' ? 2 : 0)
  const score = pts('q_phone') + pts('q_confirm') + pts('q_help') + (a.q_read === 'c' ? 1 : 0) + (a.q_voice === 'c' ? 1 : 0)
  const mode: Mode = score <= 2 ? 'independent' : score <= 5 ? 'assisted' : 'supported'
  const patch: Partial<Prefs> = {
    mode,
    textScale: a.q_read === 'a' ? 1.1 : 1.3,
    autoSpeak: a.q_read === 'c' || a.q_voice !== 'c',
    speechRate: a.q_speech === 'c' ? 0.8 : a.q_speech === 'b' ? 0.88 : 0.95,
    stepByStep: a.q_confirm !== 'a' || mode !== 'independent',
    reminderMethod: a.q_method === 'b' ? 'push' : a.q_method === 'c' ? 'family' : 'push_voice',
    escalate: true,
    sections: mode === 'independent' ? ['home', 'day', 'family', 'profile'] : mode === 'assisted' ? ['home', 'family', 'profile'] : ['home'],
  }
  if (mode === 'supported') patch.textScale = 1.4
  return { mode, patch, score }
}

type About = { color: string; animal: string; activity: string }

export default function PersonOnboarding() {
  const { t, d, lang, setLang } = useT()
  const { user, updateMe } = useAuth()
  const nav = useNavigate()
  const toast = useToast()
  const [step, setStep] = useState(0)
  const [address, setAddress] = useState(user?.profile?.preferredAddress || user?.name || '')
  // One calm lavender theme, a comfortable text size and the "assisted" preset by default; the family can fine-tune later.
  const [prefs, setPrefs] = useState<Partial<Prefs>>({ ...user?.prefs, ...presetFor('assisted'), mode: 'assisted', theme: 'lavender', textScale: 1.2, companion: user?.prefs?.companion === 'arman' ? 'arman' : 'aya', companionName: user?.prefs?.companionName || null })
  const [about, setAbout] = useState<About>({ color: '', animal: '', activity: '' })
  const [contact, setContact] = useState({ name: '', phone: '' })
  const [busy, setBusy] = useState(false)
  useApplyPrefs(prefs)

  const steps = ['address', 'lang', 'companion', 'about', 'contact', 'done'] as const
  const total = steps.length
  const cur = steps[step]
  const next = () => setStep((s) => Math.min(total - 1, s + 1))
  const back = () => (step === 0 ? nav('/welcome') : setStep((s) => s - 1))
  const who = (prefs.companion === 'arman' ? 'arman' : 'aya') as 'aya' | 'arman'

  async function finish(go: 'home' | 'invite') {
    setBusy(true)
    try {
      await updateMe({
        language: lang,
        profile: { preferredAddress: address, trustedContactName: contact.name || null, trustedContactPhone: contact.phone || null, questionnaire: { about }, onboardingDone: true },
        prefs: { ...prefs, companionName: prefs.companionName?.trim() || null },
      })
      nav(go === 'invite' ? '/p/profile?invite=1' : '/p/home', { replace: true })
    } catch (e: any) {
      toast({ title: t(`errors.${e.code}`), tone: 'rose' })
    } finally {
      setBusy(false)
    }
  }

  const chips = (key: keyof About, list: string[]) => (
    <div className="flex flex-wrap gap-2 mb-2">
      {list.map((x) => (
        <button key={x} onClick={() => setAbout((a) => ({ ...a, [key]: x }))} className={cx('px-4 py-2.5 rounded-full font-extrabold hairline transition', about[key] === x ? '!border-primary bg-primary text-primary-ink' : 'bg-surface')}>
          {x}
        </button>
      ))}
    </div>
  )

  return (
    <AuthShell back={back}>
      <div className="h-2 rounded-full bg-bg-2 overflow-hidden mt-1" aria-label={t('onb.step', { n: step + 1, total })}>
        <motion.div className="h-full bg-primary rounded-full" animate={{ width: `${((step + 1) / total) * 100}%` }} />
      </div>
      <div className="text-sm text-muted font-bold mt-2">{t('onb.step', { n: step + 1, total })}</div>
      <AnimatePresence mode="wait">
        <motion.div key={cur} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.25 }} className="mt-5 pb-10">
          {cur === 'address' && (
            <Step title={t('onb.addressTitle')}>
              <input className="field !text-xl !min-h-16" value={address} onChange={(e) => setAddress(e.target.value)} autoFocus />
              <p className="text-muted mt-2">{t('onb.addressHint')}</p>
              <Button size="xl" full className="mt-6" onClick={next} disabled={!address.trim()}>
                {t('common.continue')}
              </Button>
            </Step>
          )}
          {cur === 'lang' && (
            <Step title={t('onb.langTitle')}>
              <div className="flex flex-col gap-3">
                {LANGS.map((l) => (
                  <BigOption key={l} selected={lang === l} onClick={() => setLang(l as Lang)} label={t(`lang.${l}`)} />
                ))}
              </div>
              <Button size="xl" full className="mt-6" onClick={next}>
                {t('common.continue')}
              </Button>
            </Step>
          )}
          {cur === 'companion' && (
            <Step title={t('me.helperTitle')} note={t('me.helperNote')}>
              <div className="grid grid-cols-2 gap-3">
                {(['aya', 'arman'] as const).map((c) => (
                  <button key={c} onClick={() => setPrefs((p) => ({ ...p, companion: c }))} className={cx('card p-3 pt-4 flex flex-col items-center gap-1 transition', who === c && '!border-primary ring-4 ring-[color-mix(in_oklab,var(--primary)_25%,transparent)]')}>
                    <Companion who={c} size={120} state={who === c ? 'greeting' : 'idle'} />
                    <div className="font-extrabold text-lg">{c === 'aya' ? t('me.girl') : t('me.boy')}</div>
                  </button>
                ))}
              </div>
              <Field label={t('me.nameLabel')} className="mt-5">
                <input className="field !text-xl" value={prefs.companionName || ''} placeholder={t(`companions.${who}`)} maxLength={24} onChange={(e) => setPrefs((p) => ({ ...p, companionName: e.target.value }))} />
              </Field>
              <Button size="xl" full className="mt-6" onClick={next}>
                {t('common.continue')}
              </Button>
            </Step>
          )}
          {cur === 'about' && (
            <Step title={t('me.aboutTitle')} note={t('me.aboutNote')}>
              <div className="font-extrabold mb-2">{t('me.color')}</div>
              {chips('color', d.me.colors)}
              <div className="font-extrabold mt-5 mb-2">{t('me.animal')}</div>
              {chips('animal', d.me.animals)}
              <div className="font-extrabold mt-5 mb-2">{t('me.activity')}</div>
              {chips('activity', d.me.activities)}
              <input className="field mt-4" placeholder={t('me.other')} value={about.activity && !d.me.activities.includes(about.activity) ? about.activity : ''} maxLength={40} onChange={(e) => setAbout((a) => ({ ...a, activity: e.target.value }))} />
              <Button size="xl" full className="mt-6" onClick={next}>
                {about.color || about.animal || about.activity ? t('common.continue') : t('common.skip')}
              </Button>
            </Step>
          )}
          {cur === 'contact' && (
            <Step title={t('onb.contactTitle')} note={t('onb.contactNote')}>
              <div className="flex flex-col gap-3">
                <Field label={t('onb.contactName')}>
                  <input className="field" value={contact.name} onChange={(e) => setContact((c) => ({ ...c, name: e.target.value }))} />
                </Field>
                <Field label={t('onb.contactPhone')}>
                  <input className="field" type="tel" value={contact.phone} onChange={(e) => setContact((c) => ({ ...c, phone: e.target.value }))} />
                </Field>
              </div>
              <Button size="xl" full className="mt-6" onClick={next}>
                {contact.name ? t('common.continue') : t('common.skip')}
              </Button>
            </Step>
          )}
          {cur === 'done' && (
            <div className="flex flex-col items-center text-center gap-4 pt-4">
              <Companion who={who} state="celebrating" size={200} />
              <h1 className="font-display text-3xl font-semibold">{t('onb.doneTitle', { name: address })}</h1>
              <p className="text-lg text-ink-2">{t('onb.doneBody')}</p>
              <Button size="xl" full loading={busy} icon={ArrowRight} className="flex-row-reverse" onClick={() => finish('invite')}>
                {t('profile.invite')}
              </Button>
              <Button size="lg" variant="surface" full onClick={() => finish('home')}>
                {t('onb.finish')}
              </Button>
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </AuthShell>
  )
}

function presetFor(m: Mode): Partial<Prefs> {
  return m === 'independent'
    ? { textScale: 1.1, sections: ['home', 'day', 'family', 'profile'], stepByStep: false }
    : m === 'assisted'
      ? { textScale: 1.3, sections: ['home', 'family', 'profile'], stepByStep: true }
      : { textScale: 1.4, sections: ['home'], stepByStep: true }
}

function Step({ title, note, children, mascot }: { title: string; note?: string; children: React.ReactNode; mascot?: 'greeting' }) {
  return (
    <div>
      {mascot && (
        <div className="flex justify-center mb-2">
          <Mascot size={120} state={mascot} />
        </div>
      )}
      <h1 className="font-display text-[1.6rem] leading-tight font-semibold mb-2">{title}</h1>
      {note && <p className="text-muted mb-4">{note}</p>}
      {!note && <div className="h-3" />}
      {children}
    </div>
  )
}

export function BigOption({ label, selected, onClick }: { label: string; selected: boolean; onClick: () => void }) {
  return (
    <motion.button whileTap={{ scale: 0.98 }} onClick={onClick} className={cx('card min-h-[4.5rem] px-5 flex items-center gap-4 text-left text-xl font-extrabold transition', selected && '!border-primary bg-primary-soft')}>
      <span className={cx('w-8 h-8 rounded-full grid place-items-center shrink-0 border-2', selected ? 'bg-primary border-primary text-primary-ink' : 'border-line')}>{selected && <Check size={18} strokeWidth={3} />}</span>
      {label}
    </motion.button>
  )
}

export function ThemePicker({ value, onChange }: { value: string; onChange: (v: Prefs['theme']) => void }) {
  const { t } = useT()
  const sw: Record<string, [string, string]> = { sage: ['#dcefe3', '#2f7a58'], lavender: ['#e9e4fb', '#6551c9'], peach: ['#fbe3d6', '#b9573a'], sky: ['#dbeaf6', '#2468a0'], contrast: ['#ffffff', '#000000'] }
  return (
    <div className="grid grid-cols-5 gap-2">
      {Object.entries(sw).map(([k, [a, b]]) => (
        <button key={k} onClick={() => onChange(k as Prefs['theme'])} className={cx('flex flex-col items-center gap-1.5 p-2 rounded-2xl transition', value === k ? 'bg-surface shadow-soft ring-2 ring-primary' : '')} aria-pressed={value === k}>
          <span className="w-11 h-11 rounded-full grid place-items-center" style={{ background: a, border: `3px solid ${b}` }}>
            {value === k && <Check size={18} color={b} strokeWidth={3} />}
          </span>
          <span className="text-[0.7rem] font-bold text-center leading-tight">{t(`themes.${k}`)}</span>
        </button>
      ))}
    </div>
  )
}

export function ModeCard({ mode, selected, recommended, onClick }: { mode: Mode; selected: boolean; recommended?: boolean; onClick: () => void }) {
  const { t } = useT()
  const bars = mode === 'independent' ? [1, 1, 1, 1] : mode === 'assisted' ? [1, 1, 0, 0] : [1, 0, 0, 0]
  return (
    <motion.button whileTap={{ scale: 0.98 }} onClick={onClick} className={cx('card p-4 flex items-center gap-4 text-left transition', selected && '!border-primary bg-primary-soft')}>
      <div className="w-14 h-20 rounded-xl bg-surface hairline p-1.5 flex flex-col gap-1 shrink-0">
        {bars.map((b, i) => (
          <div key={i} className={cx('rounded', b ? 'bg-primary/70' : 'bg-transparent', i === 0 ? 'flex-[2]' : 'flex-1')} />
        ))}
      </div>
      <div className="flex-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-lg font-extrabold">{t(`modes.${mode}`)}</span>
          {recommended && <span className="text-[0.7rem] font-black uppercase px-2 py-0.5 rounded-full bg-primary text-primary-ink">{t('onb.suggested')}</span>}
        </div>
        <div className="text-ink-2 text-[0.95rem]">{t(`modes.${mode}Desc`)}</div>
      </div>
    </motion.button>
  )
}
