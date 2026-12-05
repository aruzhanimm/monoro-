import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Save, Lightbulb, Check, Mic, Home as HomeIcon, CalendarCheck, Users, UserRound, BookHeart, Clock, HeartHandshake } from 'lucide-react'
import { useT } from '../../i18n'
import { api } from '../../lib/api'
import { fmtTime, fmtWeekday } from '../../lib/format'
import { Button, Card, Field, Segmented, Toggle, Helper, useToast, cx, CATEGORY, IconBubble, Badge } from '../../components/ui'
import { ThemePicker, ModeCard } from '../auth/PersonOnboarding'
import { usePerson } from './CaregiverApp'
import { H2 } from './Overview'
import type { Mode, Prefs } from '../../lib/types'

const PRESETS: Record<Mode, Partial<Prefs>> = {
  independent: { mode: 'independent', textScale: 1.1, sections: ['home', 'day', 'family', 'profile'], stepByStep: false },
  assisted: { mode: 'assisted', textScale: 1.3, sections: ['home', 'family', 'profile'], stepByStep: true, speechRate: 0.88 },
  supported: { mode: 'supported', textScale: 1.4, sections: ['home'], stepByStep: true, speechRate: 0.85, reduceMotion: true },
}

export function SupportPage() {
  const { t, lang } = useT()
  const qc = useQueryClient()
  const toast = useToast()
  const person = usePerson()
  const p = person.data?.person
  const [draft, setDraft] = useState<Prefs | null>(null)
  useEffect(() => {
    if (p) setDraft(p.prefs)
  }, [p?.id, JSON.stringify(p?.prefs)])
  const dirty = useMemo(() => p && draft && JSON.stringify(p.prefs) !== JSON.stringify(draft), [p, draft])
  const save = useMutation({
    mutationFn: () => api('/prefs', { method: 'PATCH', body: { patch: draft } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['person'] })
      toast({ title: t('common.saved'), tone: 'mint' })
    },
  })
  const sugg = useQuery({ queryKey: ['insights', 'suggestions', 'cg'], queryFn: () => api('/assistant/insights/suggestions') })
  if (!p || !draft) return <div className="skeleton h-96" />
  const set = (patch: Partial<Prefs>) => setDraft((d) => ({ ...d!, ...patch }))
  const SECTIONS = ['home', 'day', 'family', 'memories', 'profile']
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[1.9rem] font-semibold">{t('support.title')}</h1>
          <p className="text-muted max-w-xl">{t('support.subtitle', { name: p.name })}</p>
        </div>
        <Button icon={Save} loading={save.isPending} disabled={!dirty} onClick={() => save.mutate()}>
          {t('common.save')}
        </Button>
      </div>
      {dirty && <div className="rounded-2xl bg-sun-soft px-4 py-2.5 font-bold text-[#6b4c05]">{t('support.unsaved')}</div>}

      <div className="grid xl:grid-cols-[1fr_400px] gap-6 items-start">
        <div className="flex flex-col gap-5">
          <Card className="p-5">
            <H2>{t('profile.mode')}</H2>
            <div className="grid md:grid-cols-3 gap-2">
              {(['independent', 'assisted', 'supported'] as Mode[]).map((m) => (
                <ModeCard key={m} mode={m} selected={draft.mode === m} onClick={() => set(PRESETS[m])} />
              ))}
            </div>
            <p className="text-sm text-muted mt-2">{t('modes.notMedical')}</p>
          </Card>

          <Card className="p-5">
            <H2>{t('profile.textSize')}</H2>
            <input type="range" min={1} max={1.6} step={0.05} value={draft.textScale} onChange={(e) => set({ textScale: Number(e.target.value) })} className="w-full accent-[var(--primary)] h-10" />
            <div className="mt-2"><ThemePicker value={draft.theme} onChange={(theme) => set({ theme })} /></div>
            <Toggle checked={draft.highContrast} onChange={(v) => set({ highContrast: v })} label={t('profile.contrast')} />
            <Toggle checked={!draft.reduceMotion} onChange={(v) => set({ reduceMotion: !v })} label={t('profile.motion')} desc={t('profile.motionDesc')} />
            <div className="text-sm font-bold text-ink-2 mt-2 mb-1.5">{t('support.sections')}</div>
            <div className="flex flex-wrap gap-2">
              {SECTIONS.map((s) => (
                <button key={s} disabled={s === 'home'} onClick={() => set({ sections: draft.sections.includes(s) ? draft.sections.filter((x) => x !== s) : [...draft.sections, s] })} className={cx('px-4 h-11 rounded-xl font-bold hairline', draft.sections.includes(s) && '!border-primary bg-primary-soft text-primary', s === 'home' && 'opacity-60')}>
                  {t(`nav.${s}`)}
                </button>
              ))}
            </div>
          </Card>

          <Card className="p-5">
            <H2>{t('support.voiceControl')}</H2>
            <Toggle checked={draft.voiceEnabled} onChange={(v) => set({ voiceEnabled: v })} label={t('profile.voiceOn')} />
            <Toggle checked={draft.autoSpeak} onChange={(v) => set({ autoSpeak: v })} label="Auto-speak" />
            <Toggle checked={draft.stepByStep} onChange={(v) => set({ stepByStep: v })} label={t('home.routines')} />
            <div className="grid sm:grid-cols-2 gap-4 mt-2">
              <Field label={`${t('profile.speed')}: ${draft.speechRate.toFixed(2)}`}>
                <input type="range" min={0.7} max={1.15} step={0.05} value={draft.speechRate} onChange={(e) => set({ speechRate: Number(e.target.value) })} className="w-full accent-[var(--primary)] h-10" />
              </Field>
              <Field label={`${t('profile.volume')}: ${Math.round(draft.volume * 100)}%`}>
                <input type="range" min={0.2} max={1} step={0.1} value={draft.volume} onChange={(e) => set({ volume: Number(e.target.value) })} className="w-full accent-[var(--primary)] h-10" />
              </Field>
            </div>
            <Field label={t('profile.companion')}>
              <Segmented value={draft.companion} onChange={(v) => set({ companion: v })} options={(['aya', 'arman', 'mascot'] as const).map((c) => ({ value: c, label: t(`companions.${c}`) }))} />
            </Field>
          </Card>

          <Card className="p-5">
            <H2>{t('support.reminders')}</H2>
            <div className="grid sm:grid-cols-3 gap-3">
              <Field label={t('support.interval')}>
                <input type="number" min={1} max={240} className="field" value={draft.reminderIntervalMin} onChange={(e) => set({ reminderIntervalMin: Number(e.target.value) })} />
              </Field>
              <Field label={t('support.repeats')}>
                <input type="number" min={0} max={5} className="field" value={draft.reminderMaxRepeats} onChange={(e) => set({ reminderMaxRepeats: Number(e.target.value) })} />
              </Field>
              <Field label={t('support.snooze')}>
                <input type="number" min={1} max={240} className="field" value={draft.snoozeMin} onChange={(e) => set({ snoozeMin: Number(e.target.value) })} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3 mt-3">
              <Field label={`${t('support.quiet')} ${t('common.from')}`}>
                <input type="time" className="field" value={draft.quietStart} onChange={(e) => set({ quietStart: e.target.value })} />
              </Field>
              <Field label="→">
                <input type="time" className="field" value={draft.quietEnd} onChange={(e) => set({ quietEnd: e.target.value })} />
              </Field>
            </div>
            <Toggle checked={draft.escalate} onChange={(v) => set({ escalate: v })} label={t('support.escalate')} />
            <Toggle checked={draft.privateNotifications} onChange={(v) => set({ privateNotifications: v })} label={t('profile.privateNotif')} />
          </Card>

          <Card className="p-5">
            <H2><span className="inline-flex items-center gap-2"><Lightbulb size={18} className="text-[#986c07]" />{t('support.suggestionsTitle')}</span></H2>
            {sugg.data && !sugg.data.consent && <p className="text-muted">{t('support.consentOff')}</p>}
            {sugg.data?.consent && !sugg.data.suggestions.length && <p className="text-muted">{t('support.noSuggestions')}</p>}
            {sugg.data?.suggestions.map((s: any) => (
              <div key={s.id} className="rounded-2xl bg-sun-soft/60 p-4 mb-2">
                <div className="font-bold">{s.reason[lang]}</div>
                <div className="text-xs text-muted mt-1">{t('support.evidence')}: {JSON.stringify(s.evidence)}</div>
                <div className="flex gap-2 mt-2">
                  <Button size="sm" icon={Check} onClick={async () => { await api(`/assistant/insights/suggestions/${s.id}/accept`, { body: {} }); qc.invalidateQueries() }}>{t('profile.accept')}</Button>
                  <Button size="sm" variant="ghost" onClick={async () => { await api(`/assistant/insights/suggestions/${s.id}/dismiss`, { body: {} }); qc.invalidateQueries({ queryKey: ['insights'] }) }}>{t('profile.dismiss')}</Button>
                </div>
              </div>
            ))}
          </Card>
        </div>

        <div className="xl:sticky xl:top-6">
          <div className="text-sm font-extrabold text-muted uppercase tracking-wide mb-2">{t('support.preview')}</div>
          <PreviewPhone prefs={draft} name={p.profile?.preferredAddress || p.name} lang={lang} />
        </div>
      </div>
    </div>
  )
}

/** Same design tokens, scoped to the preview element, so the caregiver sees exactly what changes. */
function PreviewPhone({ prefs, name, lang }: { prefs: Prefs; name: string; lang: any }) {
  const { t } = useT()
  const now = Date.now()
  const big = prefs.mode !== 'independent'
  const NAVI: Record<string, any> = { home: HomeIcon, day: CalendarCheck, family: Users, memories: BookHeart, profile: UserRound }
  return (
    <div className="mx-auto w-[340px] rounded-[44px] p-3 bg-[#1d2a23] shadow-lift">
      <div data-theme={prefs.theme} data-contrast={String(prefs.highContrast)} data-mascot={prefs.mascotColor} className="rounded-[34px] overflow-hidden bg-bg text-ink h-[640px] relative">
        <div style={{ zoom: prefs.textScale * 0.82 } as any} className="p-4 flex flex-col gap-3 h-full overflow-hidden">
          <div className="font-extrabold">{name}</div>
          <div className="rounded-[22px] hairline p-4 bg-gradient-to-br from-[#fff3d9] to-[#e6f7ee] text-[#1d2a23]">
            <div className="font-display text-2xl font-semibold">{fmtWeekday(now, lang)}</div>
            <div className="text-2xl font-black">{fmtTime(now, lang)}</div>
          </div>
          <div className="flex items-end gap-2">
            <Helper prefs={prefs} size={big ? 90 : 80} state="greeting" />
            <div className="card px-3 py-2 text-sm font-bold flex-1 mb-3">{t('home.greetLine', { greet: t('partOfDay.morning'), name })}</div>
          </div>
          <div className="card p-3">
            <div className="flex items-center gap-2">
              <IconBubble icon={CATEGORY.water.icon} tone="sky" size={big ? 48 : 40} />
              <div>
                <div className="text-xs text-muted font-bold flex items-center gap-1"><Clock size={11} /> 11:00</div>
                <div className={cx('font-extrabold', big ? 'text-lg' : '')}>{t('cat.water')}</div>
              </div>
            </div>
            <div className={cx('mt-2 rounded-2xl bg-primary text-primary-ink font-extrabold flex items-center justify-center', big ? 'h-14 text-lg' : 'h-11')}>{t('day.doneBtn')}</div>
          </div>
          {prefs.voiceEnabled && (
            <div className={cx('rounded-[22px] bg-primary text-primary-ink flex items-center gap-3 px-4 font-extrabold', big ? 'h-20 text-lg' : 'h-16')}>
              <Mic /> {t('assistant.tapToTalk')}
            </div>
          )}
          <div className={cx('rounded-2xl bg-surface hairline flex items-center justify-center gap-2 font-extrabold', big ? 'h-16 text-lg' : 'h-12')}>
            <HeartHandshake size={18} /> {t('home.contact')}
          </div>
          {prefs.sections.length > 1 && (
            <div className="absolute bottom-3 left-3 right-3 card flex p-1 gap-1">
              {prefs.sections.map((s) => {
                const I = NAVI[s]
                return (
                  <div key={s} className={cx('flex-1 flex flex-col items-center justify-center rounded-xl text-[0.6rem] font-bold', big ? 'h-14' : 'h-11', s === 'home' ? 'bg-primary-soft text-primary' : 'text-muted')}>
                    {I && <I size={16} />}
                    {t(`nav.${s}`)}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
      <div className="text-center text-xs text-white/60 mt-2"><Badge tone="neutral">{t(`modes.${prefs.mode}`)}</Badge></div>
    </div>
  )
}
