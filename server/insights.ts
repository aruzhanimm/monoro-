import { all, one, run, id, now, j } from './db.ts'
import { getPrefs } from './prefs.ts'
import { localDate, addDays, zonedToUtc } from './time.ts'
import { asLang, fmtDate, fmtTime, type Lang } from './i18n.ts'
import { chat, aiEnabled } from './ai/openai.ts'

const DONE = ['done', 'caregiver_confirmed']

export function dayStats(personId: string, date: string) {
  const rows = all<any>(
    "SELECT o.status, o.snoozes, o.attempts, t.category FROM task_occurrences o JOIN tasks t ON t.id = o.task_id WHERE o.person_id = ? AND o.local_date = ? AND o.status != 'cancelled'",
    personId, date,
  )
  const byCat: Record<string, { total: number; confirmed: number }> = {}
  for (const r of rows) {
    byCat[r.category] ||= { total: 0, confirmed: 0 }
    byCat[r.category].total++
    if (DONE.includes(r.status)) byCat[r.category].confirmed++
  }
  return {
    date,
    total: rows.length,
    confirmedByUser: rows.filter((r) => r.status === 'done').length,
    confirmedByFamily: rows.filter((r) => r.status === 'caregiver_confirmed').length,
    notConfirmed: rows.filter((r) => r.status === 'missed').length,
    needsHelp: rows.filter((r) => r.status === 'needs_help').length,
    open: rows.filter((r) => ['scheduled', 'pending', 'snoozed'].includes(r.status)).length,
    snoozes: rows.reduce((s, r) => s + r.snoozes, 0),
    remindersSent: rows.reduce((s, r) => s + r.attempts, 0),
    byCategory: byCat,
  }
}

export function summary(personId: string, range: 'day' | 'week', lang: Lang) {
  const u = one<any>('SELECT name, timezone FROM users WHERE id = ?', personId)
  const tz = u.timezone
  const today = localDate(now(), tz)
  const days = range === 'week' ? 7 : 1
  const series = Array.from({ length: 7 }, (_, i) => dayStats(personId, addDays(today, i - 6)))
  const period = series.slice(7 - days)
  const sum = (k: keyof ReturnType<typeof dayStats>) => period.reduce((s, d) => s + (d[k] as number), 0)
  const facts = {
    total: sum('total'),
    confirmedByUser: sum('confirmedByUser'),
    confirmedByFamily: sum('confirmedByFamily'),
    notConfirmed: sum('notConfirmed'),
    needsHelp: sum('needsHelp'),
    open: sum('open'),
    snoozes: sum('snoozes'),
    remindersSent: sum('remindersSent'),
  }
  const byCategory: Record<string, { total: number; confirmed: number }> = {}
  for (const d of period)
    for (const [c, v] of Object.entries(d.byCategory)) {
      byCategory[c] ||= { total: 0, confirmed: 0 }
      byCategory[c].total += v.total
      byCategory[c].confirmed += v.confirmed
    }
  const since = range === 'week' ? zonedToUtc(addDays(today, -6), '00:00', tz) : zonedToUtc(today, '00:00', tz)
  const help = one<any>('SELECT COUNT(*) n FROM help_requests WHERE person_id = ? AND created_at >= ?', personId, since).n
  const calendarChanges = all<any>(
    "SELECT a.type, a.data, a.created_at, u.name FROM activity_logs a LEFT JOIN users u ON u.id = a.actor_id WHERE a.person_id = ? AND a.created_at >= ? AND (a.type LIKE 'event_%' OR a.type LIKE 'task_created' OR a.type LIKE 'task_updated' OR a.type LIKE 'task_deleted') ORDER BY a.created_at DESC LIMIT 10",
    personId, since,
  ).map((r) => ({ type: r.type, title: j<any>(r.data, {}).title, by: r.name, at: r.created_at }))
  const next = one<any>("SELECT * FROM scheduled_events WHERE person_id = ? AND starts_at > ? AND status != 'cancelled' ORDER BY starts_at LIMIT 1", personId, now())

  // Statistical observations — plain comparisons, explicitly non-medical.
  const observations: { key: string; values: Record<string, any> }[] = []
  const rate = (d: { total: number; confirmedByUser: number; confirmedByFamily: number }) => (d.total ? (d.confirmedByUser + d.confirmedByFamily) / d.total : null)
  const prev = series.slice(0, 6).filter((d) => d.total > 0)
  const avgPrev = prev.length ? prev.reduce((s, d) => s + (rate(d) || 0), 0) / prev.length : null
  const todayRate = rate(series[6])
  if (range === 'day' && todayRate !== null && avgPrev !== null && series[6].open === 0 && Math.abs(todayRate - avgPrev) >= 0.2)
    observations.push({ key: todayRate < avgPrev ? 'lower_than_usual' : 'higher_than_usual', values: { today: Math.round(todayRate * 100), avg: Math.round(avgPrev * 100) } })
  const worstCat = Object.entries(byCategory).filter(([, v]) => v.total >= 2).sort((a, b) => a[1].confirmed / a[1].total - b[1].confirmed / b[1].total)[0]
  if (worstCat && worstCat[1].confirmed / worstCat[1].total < 0.6) observations.push({ key: 'category_unconfirmed', values: { category: worstCat[0], confirmed: worstCat[1].confirmed, total: worstCat[1].total } })
  if (facts.snoozes >= 3) observations.push({ key: 'many_snoozes', values: { n: facts.snoozes } })

  return {
    range,
    personName: u.name,
    facts: { ...facts, helpRequests: help },
    byCategory,
    series: series.map((d) => ({ date: d.date, total: d.total, confirmed: d.confirmedByUser + d.confirmedByFamily, notConfirmed: d.notConfirmed, needsHelp: d.needsHelp, snoozes: d.snoozes })),
    nextEvent: next ? { title: next.title, startsAt: next.starts_at, when: `${fmtDate(next.starts_at, tz, lang)}, ${fmtTime(next.starts_at, tz, lang)}`, status: next.status } : null,
    calendarChanges,
    observations,
  }
}

const TEMPLATE: Record<Lang, (s: ReturnType<typeof summary>) => string> = {
  ru: (s) =>
    `${s.range === 'week' ? 'За неделю' : 'Сегодня'} подтверждено ${s.facts.confirmedByUser + s.facts.confirmedByFamily} из ${s.facts.total} запланированных действий.` +
    (s.facts.notConfirmed ? ` Без подтверждения: ${s.facts.notConfirmed}.` : '') +
    (s.facts.open ? ` Ещё впереди: ${s.facts.open}.` : '') +
    (s.nextEvent ? ` Следующая встреча: ${s.nextEvent.when}.` : ''),
  en: (s) =>
    `${s.range === 'week' ? 'This week' : 'Today'} ${s.facts.confirmedByUser + s.facts.confirmedByFamily} of ${s.facts.total} planned activities were confirmed.` +
    (s.facts.notConfirmed ? ` Not confirmed: ${s.facts.notConfirmed}.` : '') +
    (s.facts.open ? ` Still ahead: ${s.facts.open}.` : '') +
    (s.nextEvent ? ` Next visit: ${s.nextEvent.when}.` : ''),
  kk: (s) =>
    `${s.range === 'week' ? 'Осы аптада' : 'Бүгін'} ${s.facts.total} жоспарланған істің ${s.facts.confirmedByUser + s.facts.confirmedByFamily} расталды.` +
    (s.facts.notConfirmed ? ` Расталмағаны: ${s.facts.notConfirmed}.` : '') +
    (s.facts.open ? ` Алда: ${s.facts.open}.` : '') +
    (s.nextEvent ? ` Келесі кездесу: ${s.nextEvent.when}.` : ''),
}

/** AI-phrased explanation built ONLY from the computed facts; clearly labelled in UI. */
export async function aiSummary(personId: string, range: 'day' | 'week', lang: Lang) {
  const s = summary(personId, range, lang)
  const templ = TEMPLATE[lang](s)
  if (!aiEnabled()) return { text: templ, engine: 'template', data: s }
  try {
    const msg = await chat({
      messages: [
        {
          role: 'system',
          content: `You write a short daily-care summary for a family caregiver in ${lang === 'kk' ? 'Kazakh' : lang === 'ru' ? 'Russian' : 'English'}. 3 sentences max. Use ONLY the JSON facts. Rules: no medical conclusions, never suggest dementia is progressing, never say an unconfirmed activity was not done (say "not confirmed"). Optionally end with one practical, kind suggestion (e.g. a check-in call). No emojis, no markdown.`,
        },
        { role: 'user', content: JSON.stringify({ facts: s.facts, byCategory: s.byCategory, observations: s.observations, nextEvent: s.nextEvent, range }) },
      ],
      max_tokens: 220,
      temperature: 0.3,
    })
    return { text: (msg.content || templ).trim(), engine: 'openai', data: s }
  } catch {
    return { text: templ, engine: 'template', data: s }
  }
}

// ---------------- Adaptive Support Engine ----------------
type Sugg = { kind: string; patch: Record<string, any>; reason: Record<Lang, string>; evidence: Record<string, any> }

export function computeSuggestions(personId: string) {
  const prefs = getPrefs(personId)
  if (!prefs.adaptiveConsent) return { consent: false, suggestions: [] as any[] }
  const since = now() - 7 * 86400e3
  const occ = all<any>("SELECT status, snoozes FROM task_occurrences WHERE person_id = ? AND scheduled_at >= ? AND scheduled_at <= ? AND status != 'cancelled'", personId, since, now())
  const signals = all<any>("SELECT type, COUNT(*) n FROM activity_logs WHERE person_id = ? AND created_at >= ? AND type LIKE 'signal_%' GROUP BY type", personId, since)
  const sig = (t: string) => signals.find((s) => s.type === `signal_${t}`)?.n || 0
  const out: Sugg[] = []
  const snoozed = occ.filter((o) => o.snoozes > 0).length
  if (occ.length >= 5 && snoozed / occ.length >= 0.4)
    out.push({
      kind: 'reminder_interval',
      patch: { reminderIntervalMin: Math.min(60, prefs.reminderIntervalMin + 10) },
      evidence: { snoozed, total: occ.length },
      reason: {
        ru: `Напоминания часто откладываются (${snoozed} из ${occ.length} за 7 дней). Можно увеличить интервал между повторами.`,
        en: `Reminders were often postponed (${snoozed} of ${occ.length} in 7 days). A longer gap between repeats may feel calmer.`,
        kk: `Еске салулар жиі кейінге қалдырылды (7 күнде ${occ.length}-тің ${snoozed}). Қайталау аралығын ұзартуға болады.`,
      },
    })
  if (sig('replay_audio') >= 5 && prefs.speechRate > 0.75)
    out.push({
      kind: 'speech_rate',
      patch: { speechRate: Math.round((prefs.speechRate - 0.1) * 100) / 100 },
      evidence: { replays: sig('replay_audio') },
      reason: { ru: `Ответы часто прослушивались повторно (${sig('replay_audio')} раз). Можно сделать речь медленнее.`, en: `Answers were replayed ${sig('replay_audio')} times. Slower speech may help.`, kk: `Жауаптар ${sig('replay_audio')} рет қайта тыңдалды. Сөйлеуді баяулатуға болады.` },
    })
  if (sig('voice_used') >= 6 && sig('voice_used') > 2 * sig('text_used') && !prefs.autoSpeak)
    out.push({
      kind: 'voice_first',
      patch: { autoSpeak: true },
      evidence: { voice: sig('voice_used'), text: sig('text_used') },
      reason: { ru: 'Голос используется чаще текста. Можно включить автоматическое озвучивание.', en: 'Voice is used more than text. Auto-speak can be turned on.', kk: 'Дауыс мәтіннен жиі қолданылады. Автоматты дыбыстауды қосуға болады.' },
    })
  if (sig('misstap') + sig('back_nav') >= 8 && prefs.textScale < 1.5)
    out.push({
      kind: 'bigger_text',
      patch: { textScale: Math.min(1.6, Math.round((prefs.textScale + 0.15) * 100) / 100) },
      evidence: { misstaps: sig('misstap'), back: sig('back_nav') },
      reason: { ru: 'Были трудности с нажатием и переходами. Крупнее текст и кнопки могут помочь.', en: 'There were some difficulties with taps and navigation. Larger text and buttons may help.', kk: 'Басу мен өтуде қиындықтар болды. Үлкенірек мәтін мен түймелер көмектесуі мүмкін.' },
    })
  const help = occ.filter((o) => o.status === 'needs_help').length
  if (help >= 3 && !prefs.stepByStep)
    out.push({
      kind: 'step_by_step',
      patch: { stepByStep: true },
      evidence: { needsHelp: help },
      reason: { ru: `Помощь с делами просили ${help} раза. Можно включить пошаговые инструкции.`, en: `Help was requested ${help} times. Step-by-step guidance can be turned on.`, kk: `Көмек ${help} рет сұралды. Қадамдық нұсқауларды қосуға болады.` },
    })
  // persist (one open suggestion per kind)
  for (const s of out) {
    if (one("SELECT 1 FROM suggestions WHERE person_id = ? AND kind = ? AND (status = 'open' OR (status = 'dismissed' AND decided_at > ?))", personId, s.kind, now() - 3 * 86400e3)) continue
    run('INSERT INTO suggestions (id, person_id, kind, patch, reason, evidence, created_at) VALUES (?,?,?,?,?,?,?)', id(), personId, s.kind, JSON.stringify(s.patch), JSON.stringify(s.reason), JSON.stringify(s.evidence), now())
  }
  const open = all<any>("SELECT * FROM suggestions WHERE person_id = ? AND status = 'open' ORDER BY created_at DESC", personId)
  return { consent: true, suggestions: open.map((s) => ({ id: s.id, kind: s.kind, patch: j(s.patch, {}), reason: j(s.reason, {}), evidence: j(s.evidence, {}), createdAt: s.created_at })) }
}

export function assistantStats(personId: string) {
  // Privacy by design: family sees usage trends, never transcripts.
  const since = now() - 7 * 86400e3
  const rows = all<any>(
    "SELECT m.engine, m.tools, m.latency_ms FROM assistant_messages m JOIN assistant_sessions s ON s.id = m.session_id WHERE s.user_id = ? AND m.role = 'assistant' AND m.created_at >= ?",
    personId, since,
  )
  const topics: Record<string, number> = {}
  for (const r of rows) for (const t of j<string[]>(r.tools, [])) topics[t] = (topics[t] || 0) + 1
  return {
    questions7d: rows.length,
    avgLatencyMs: rows.length ? Math.round(rows.reduce((s, r) => s + (r.latency_ms || 0), 0) / rows.length) : null,
    topics,
    safetyResponses: rows.filter((r) => r.engine === 'safety').length,
  }
}

export { asLang }
