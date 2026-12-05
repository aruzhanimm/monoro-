import { motion, AnimatePresence } from 'framer-motion'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, ArrowRight, Type } from 'lucide-react'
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

export default function PersonOnboarding() {
  const { t, lang, setLang } = useT()
  const { user, updateMe } = useAuth()
  const nav = useNavigate()
  const toast = useToast()
  const [step, setStep] = useState(0)
  const [address, setAddress] = useState(user?.profile?.preferredAddress || user?.name || '')
  const [prefs, setPrefs] = useState<Partial<Prefs>>({ ...user?.prefs })
  const [answers, setAnswers] = useState<Ans>({})
  const [contact, setContact] = useState({ name: '', phone: '' })
  const [busy, setBusy] = useState(false)
  useApplyPrefs(prefs)

  const suggestion = useMemo(() => suggestFromAnswers(answers), [answers])
  const steps = ['address', 'lang', 'read', ...QUESTIONS, 'suggest', 'companion', 'contact', 'done'] as const
  const total = steps.length
  const cur = steps[step]
  const next = () => setStep((s) => Math.min(total - 1, s + 1))
  const back = () => (step === 0 ? nav('/welcome') : setStep((s) => s - 1))

  async function finish(go: 'home' | 'invite') {
    setBusy(true)
    try {
      await updateMe({
        language: lang,
        profile: { preferredAddress: address, trustedContactName: contact.name || null, trustedContactPhone: contact.phone || null, questionnaire: answers, onboardingDone: true },
        prefs,
      })
      nav(go === 'invite' ? '/p/profile?invite=1' : '/p/home', { replace: true })
    } catch (e: any) {
      toast({ title: t(`errors.${e.code}`), tone: 'rose' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell back={back}>
      <div className="h-2 rounded-full bg-bg-2 overflow-hidden mt-1" aria-label={t('onb.step', { n: step + 1, total })}>
        <motion.div className="h-full bg-primary rounded-full" animate={{ width: `${((step + 1) / total) * 100}%` }} />
      </div>
      <div className="text-sm text-muted font-bold mt-2">{t('onb.step', { n: step + 1, total })}</div>
      <AnimatePresence mode="wait">
        <motion.div key={cur} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.25 }} className="mt-5 pb-10">
          {cur === 'address' && (
            <Step title={t('onb.addressTitle')} mascot="greeting">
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
          {cur === 'read' && (
            <Step title={t('onb.readTitle')}>
              <div className="card p-5">
                <div className="font-extrabold text-ink" style={{ fontSize: '1.5rem' }}>
                  {t('onb.readQ')}
                </div>
                <div className="flex items-center gap-3 mt-4">
                  <Type size={18} />
                  <input type="range" min={1} max={1.6} step={0.05} value={prefs.textScale || 1.1} onChange={(e) => setPrefs((p) => ({ ...p, textScale: Number(e.target.value) }))} className="flex-1 accent-[var(--primary)] h-10" aria-label={t('onb.textSize')} />
                  <Type size={30} />
                </div>
              </div>
              <div className="font-extrabold mt-6 mb-3">{t('onb.themeTitle')}</div>
              <ThemePicker value={prefs.theme || 'sage'} onChange={(theme) => setPrefs((p) => ({ ...p, theme }))} />
              <Button size="xl" full className="mt-6" onClick={next}>
                {t('common.continue')}
              </Button>
            </Step>
          )}
          {(QUESTIONS as readonly string[]).includes(cur) && (
            <Step title={t(`onb.${cur}`)} note={cur === 'q_phone' ? t('onb.supportNote') : undefined}>
              <div className="flex flex-col gap-3">
                {(['a', 'b', 'c'] as const).map((o) => (
                  <BigOption
                    key={o}
                    selected={answers[cur as keyof Ans] === o}
                    label={t(`onb.${cur}_${o}`)}
                    onClick={() => {
                      setAnswers((a) => ({ ...a, [cur]: o }))
                      setTimeout(next, 220)
                    }}
                  />
                ))}
              </div>
              <button onClick={next} className="mt-5 w-full text-center font-bold text-muted py-3">
                {t('common.skip')}
              </button>
            </Step>
          )}
          {cur === 'suggest' && (
            <Step title={t('onb.suggested')}>
              <div className="flex flex-col gap-3">
                {(['independent', 'assisted', 'supported'] as Mode[]).map((m) => (
                  <ModeCard key={m} mode={m} selected={(prefs.mode || suggestion.mode) === m} recommended={suggestion.mode === m} onClick={() => setPrefs((p) => ({ ...p, ...suggestFromAnswers(answers).patch, ...presetFor(m), mode: m }))} />
                ))}
              </div>
              <p className="text-sm text-muted mt-3">{t('onb.suggestedNote')} {t('modes.notMedical')}</p>
              <Button
                size="xl"
                full
                className="mt-5"
                onClick={() => {
                  if (!prefs.mode || prefs.mode === user?.prefs.mode) setPrefs((p) => ({ ...p, ...suggestion.patch }))
                  next()
                }}
              >
                {t('onb.useThis')}
              </Button>
            </Step>
          )}
          {cur === 'companion' && (
            <Step title={t('onb.companionTitle')} note={t('onb.companionNote')}>
              <div className="grid grid-cols-3 gap-2.5">
                {(['aya', 'arman', 'mascot'] as const).map((c) => (
                  <button key={c} onClick={() => setPrefs((p) => ({ ...p, companion: c }))} className={cx('card p-2 pt-3 flex flex-col items-center gap-1 transition', prefs.companion === c && '!border-primary ring-4 ring-[color-mix(in_oklab,var(--primary)_25%,transparent)]')}>
                    {c === 'mascot' ? <Mascot size={86} state={prefs.companion === c ? 'greeting' : 'idle'} /> : <Companion who={c} size={86} state={prefs.companion === c ? 'greeting' : 'idle'} />}
                    <div className="font-extrabold">{t(`companions.${c}`)}</div>
                    <div className="text-[0.72rem] text-muted text-center leading-tight">{t(`companions.${c}Desc`)}</div>
                  </button>
                ))}
              </div>
              {prefs.companion === 'mascot' && (
                <Field label={t('onb.mascotName')} className="mt-4">
                  <input className="field" value={prefs.mascotName || ''} placeholder={t('brand.mascot')} onChange={(e) => setPrefs((p) => ({ ...p, mascotName: e.target.value }))} />
                </Field>
              )}
              <Button size="xl" full className="mt-6" onClick={next}>
                {t('common.continue')}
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
              {prefs.companion === 'aya' || prefs.companion === 'arman' ? <Companion who={prefs.companion} state="celebrating" size={200} /> : <Mascot state="celebrating" size={190} />}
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
