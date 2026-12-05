import { all, one, run, id, now, logActivity } from '../db.ts'
import { config } from '../config.ts'
import { getPrefs } from '../prefs.ts'
import { notify } from '../push.ts'
import { broadcastChange } from '../realtime.ts'
import { caregiversWithPerm } from '../access.ts'
import { issueActionToken, HttpError, signedFileUrl } from '../auth.ts'
import { asLang, st, fmtTime, relPhrase, type Lang } from '../i18n.ts'
import { isInQuietHours, localDate, zonedToUtc } from '../time.ts'
import { materialize } from './occurrences.ts'
import { demoText } from '../seed/demo.ts'

type PersonRow = { id: string; name: string; language: string; timezone: string; is_demo: number; preferred_address: string | null }
type OccRow = {
  id: string
  task_id: string
  person_id: string
  scheduled_at: number
  status: string
  attempts: number
  snoozes: number
  next_attempt_at: number
  title: string
  category: string
  photo?: string | null
  repeat_interval_min: number | null
  max_repeats: number | null
  escalate: number
}

export const STATUSES = ['scheduled', 'pending', 'done', 'snoozed', 'needs_help', 'missed', 'caregiver_confirmed', 'cancelled'] as const
const OPEN = ['scheduled', 'pending', 'snoozed']
const MAX_SNOOZES = 3
const STALE_MS = 3 * 60 * 60 * 1000 // never fire reminders that are > 3h late (e.g. after downtime)

function person(personId: string) {
  return one<PersonRow>(
    'SELECT u.id, u.name, u.language, u.timezone, u.is_demo, p.preferred_address FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id WHERE u.id = ?',
    personId,
  )
}

export function reminderSettings(p: PersonRow, occ: Pick<OccRow, 'repeat_interval_min' | 'max_repeats'>) {
  const prefs = getPrefs(p.id)
  // Demo households run on compressed time so a 3-minute pitch can show the whole escalation chain.
  const demo = !!p.is_demo
  const interval = demo ? 0.5 : occ.repeat_interval_min ?? prefs.reminderIntervalMin
  const maxRepeats = demo ? 1 : occ.max_repeats ?? prefs.reminderMaxRepeats
  const snoozeMin = demo ? 0.5 : prefs.snoozeMin
  return { interval, maxRepeats, snoozeMin, prefs }
}

export function reminderNotification(p: PersonRow, task: Pick<OccRow, 'title' | 'category' | 'photo'>, attempt: number) {
  const lang = asLang(p.language)
  const prefs = getPrefs(p.id)
  const address = p.preferred_address || p.name
  const name = p.is_demo ? demoText(address, lang) : address
  const taskTitle = p.is_demo ? demoText(task.title, lang) : task.title
  const isMed = task.category === 'medication'
  const base = attempt === 1 ? st(lang, 'reminder_body', { address: name, title: taskTitle }) : st(lang, 'reminder_repeat', { title: taskTitle })
  const body = isMed ? `${base} ${st(lang, 'med_note')}` : base
  const title = (p.is_demo ? st(lang, 'demo_prefix') : '') + st(lang, 'reminder_title')
  const labels: Record<Lang, [string, string, string]> = {
    ru: ['Сделано', 'Позже', 'Нужна помощь'],
    en: ['Done', 'Later', 'I need help'],
    kk: ['Орындалды', 'Кейінірек', 'Көмек керек'],
  }
  const [lDone, lLater, lHelp] = labels[lang]
  return {
    title: prefs.privateNotifications ? 'Memoro' : title,
    body: prefs.privateNotifications ? (lang === 'en' ? 'You have a reminder' : lang === 'kk' ? 'Сізге еске салу бар' : 'У вас напоминание') : body,
    image: prefs.privateNotifications ? null : signedFileUrl(task.photo),
    actions: [
      { action: 'done', title: lDone },
      { action: 'snooze', title: lLater },
      { action: 'help', title: lHelp },
    ],
  }
}

async function sendPersonReminder(p: PersonRow, occ: OccRow, attempt: number) {
  const { title, body, image, actions } = reminderNotification(p, occ, attempt)
  return notify({
    userId: p.id,
    personId: p.id,
    type: 'reminder',
    title,
    body,
    url: `/p/reminder/${occ.id}`,
    data: { occurrenceId: occ.id, attempt },
    ref: { type: 'occ', id: occ.id, attempt },
    push: {
      tag: `occ-${occ.id}`,
      renotify: true,
      requireInteraction: true,
      occurrenceId: occ.id,
      actionToken: issueActionToken(p.id, occ.id),
      actions,
      ...(image ? { image: new URL(image, config.publicUrl).href } : {}),
    },
  })
}

async function escalate(p: PersonRow, occ: OccRow) {
  const prefs = getPrefs(p.id)
  if (!occ.escalate || !prefs.escalate) return
  for (const cg of caregiversWithPerm(p.id, 'alerts')) {
    const cgu = one<{ language: string }>('SELECT language FROM users WHERE id = ?', cg)
    const lang = asLang(cgu?.language)
    await notify({
      userId: cg,
      personId: p.id,
      type: 'escalation',
      title: (p.is_demo ? st(lang, 'demo_prefix') : '') + st(lang, 'escalate_title', { name: p.name }),
      body: st(lang, 'escalate_body', { title: p.is_demo ? demoText(occ.title, lang) : occ.title, time: fmtTime(occ.scheduled_at, p.timezone, lang), n: occ.attempts }),
      url: `/c/overview?occ=${occ.id}`,
      data: { occurrenceId: occ.id },
      ref: { type: 'esc', id: occ.id, attempt: occ.attempts },
      push: { tag: `esc-${occ.id}`, requireInteraction: true, actionToken: issueActionToken(cg, occ.id), actions: [{ action: 'remind', title: lang === 'en' ? 'Remind again' : lang === 'kk' ? 'Қайта еске салу' : 'Напомнить ещё раз' }] },
    })
  }
}

/** One scheduler pass. Every state transition is a guarded UPDATE so concurrent ticks can't double-send. */
export async function tick(at = now()) {
  const people = all<PersonRow>(
    "SELECT u.id, u.name, u.language, u.timezone, u.is_demo, p.preferred_address FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id WHERE u.role = 'person'",
  )
  for (const p of people) materialize(p.id, p.timezone, 2, at)

  const due = all<OccRow>(
    `SELECT o.*, t.title, t.category, t.photo, t.repeat_interval_min, t.max_repeats, t.escalate
       FROM task_occurrences o JOIN tasks t ON t.id = o.task_id
      WHERE o.status IN ('scheduled','pending','snoozed') AND o.next_attempt_at <= ? AND t.active = 1
      ORDER BY o.next_attempt_at LIMIT 200`,
    at,
  )
  const touched = new Set<string>()
  for (const occ of due) {
    const p = people.find((x) => x.id === occ.person_id) || person(occ.person_id)
    if (!p) continue
    const { interval, maxRepeats, prefs } = reminderSettings(p, occ)
    const step = interval * 60000

    if (occ.status === 'scheduled') {
      if (at - occ.scheduled_at > STALE_MS) {
        run("UPDATE task_occurrences SET status = 'missed', updated_at = ? WHERE id = ? AND status = 'scheduled'", at, occ.id)
        touched.add(p.id)
        continue
      }
      const r = run(
        "UPDATE task_occurrences SET status = 'pending', attempts = 1, next_attempt_at = ?, updated_at = ? WHERE id = ? AND status = 'scheduled'",
        at + step, at, occ.id,
      )
      if (Number(r.changes) === 1) {
        await sendPersonReminder(p, occ, 1)
        logActivity(p.id, null, 'reminder_sent', { occurrenceId: occ.id, title: occ.title, attempt: 1 })
        touched.add(p.id)
      }
      continue
    }

    const allowed = 1 + maxRepeats + occ.snoozes
    if (occ.status === 'snoozed' || (occ.status === 'pending' && occ.attempts < allowed)) {
      // Quiet hours: defer repeats (never the first reminder the family deliberately scheduled).
      if (!p.is_demo && isInQuietHours(at, p.timezone, prefs.quietStart, prefs.quietEnd)) {
        const today = localDate(at, p.timezone)
        let end = zonedToUtc(today, prefs.quietEnd, p.timezone)
        if (end <= at) end += 24 * 3600 * 1000
        run('UPDATE task_occurrences SET next_attempt_at = ?, updated_at = ? WHERE id = ?', end, at, occ.id)
        continue
      }
      const nextAttempt = occ.attempts + 1
      const r = run(
        "UPDATE task_occurrences SET status = 'pending', attempts = ?, next_attempt_at = ?, updated_at = ? WHERE id = ? AND attempts = ? AND status = ?",
        nextAttempt, at + step, at, occ.id, occ.attempts, occ.status,
      )
      if (Number(r.changes) === 1) {
        await sendPersonReminder(p, occ, nextAttempt)
        logActivity(p.id, null, 'reminder_sent', { occurrenceId: occ.id, title: occ.title, attempt: nextAttempt })
        touched.add(p.id)
      }
      continue
    }

    // All reminders used → "not confirmed in time" (NOT "not done") and alert family once.
    const r = run(
      "UPDATE task_occurrences SET status = 'missed', escalated_at = ?, next_attempt_at = NULL, updated_at = ? WHERE id = ? AND status = 'pending' AND attempts = ?",
      at, at, occ.id, occ.attempts,
    )
    if (Number(r.changes) === 1) {
      logActivity(p.id, null, 'not_confirmed', { occurrenceId: occ.id, title: occ.title, attempts: occ.attempts })
      await escalate(p, occ)
      touched.add(p.id)
    }
  }

  // Upcoming visits / appointments: one heads-up before start.
  const events = all<any>(
    `SELECT * FROM scheduled_events WHERE status != 'cancelled' AND reminded_at IS NULL
      AND starts_at - remind_before_min * 60000 <= ? AND starts_at > ?`,
    at, at - 5 * 60000,
  )
  for (const e of events) {
    const r = run('UPDATE scheduled_events SET reminded_at = ? WHERE id = ? AND reminded_at IS NULL', at, e.id)
    if (Number(r.changes) !== 1) continue
    const p = person(e.person_id)
    if (!p) continue
    const lang = asLang(p.language)
    const host = e.host_member_id ? one<any>('SELECT name, relation FROM family_members WHERE id = ?', e.host_member_id) : null
    const when = `${st(lang, 'at')} ${fmtTime(e.starts_at, p.timezone, lang)}`
    await notify({
      userId: p.id,
      personId: p.id,
      type: 'event_soon',
      title: (p.is_demo ? st(lang, 'demo_prefix') : '') + st(lang, 'event_soon_title'),
      body: host ? st(lang, 'event_visit', { when, who: relPhrase(host.relation, host.name, lang) }) : st(lang, 'event_generic', { when, title: e.title }),
      url: `/p/event/${e.id}`,
      ref: { type: 'event', id: e.id, attempt: 1 },
      push: { tag: `ev-${e.id}` },
    })
    touched.add(p.id)
  }
  for (const pid of touched) broadcastChange(pid, ['today', 'activity', 'notifications'])
  return { due: due.length, events: events.length }
}

let timer: NodeJS.Timeout | null = null
let running = false
export function startScheduler() {
  if (timer) return
  const loop = async () => {
    if (running) return
    running = true
    try {
      await tick()
    } catch (e) {
      console.error('[scheduler]', e)
    } finally {
      running = false
    }
  }
  timer = setInterval(loop, Math.min(config.tickMs, 5000))
  loop()
  console.log(`[scheduler] running every ${Math.min(config.tickMs, 5000)}ms`)
}

// ---------------- actions on an occurrence ----------------
export type OccAction = 'done' | 'snooze' | 'help' | 'caregiver_confirm' | 'remind' | 'reschedule' | 'unsure'

export async function actOnOccurrence(occId: string, actorId: string, action: OccAction, source: string, opts: { time?: string; note?: string } = {}) {
  const occ = one<OccRow & { person_id: string }>(
    `SELECT o.*, t.title, t.category, t.photo, t.repeat_interval_min, t.max_repeats, t.escalate
       FROM task_occurrences o JOIN tasks t ON t.id = o.task_id WHERE o.id = ?`,
    occId,
  )
  if (!occ) throw new HttpError(404, 'not_found')
  const p = person(occ.person_id)!
  const at = now()
  const { snoozeMin, interval } = reminderSettings(p, occ)
  const actor = one<{ name: string; role: string }>('SELECT name, role FROM users WHERE id = ?', actorId)

  if (action === 'done') {
    if (occ.status === 'cancelled') throw new HttpError(409, 'cancelled')
    run(
      "UPDATE task_occurrences SET status = 'done', confirmed_at = ?, confirmed_by = ?, confirm_source = ?, next_attempt_at = NULL, updated_at = ? WHERE id = ?",
      at, actorId, source, at, occId,
    )
  } else if (action === 'snooze') {
    if (occ.snoozes >= MAX_SNOOZES) throw new HttpError(409, 'snooze_limit')
    const until = at + snoozeMin * 60000
    run(
      "UPDATE task_occurrences SET status = 'snoozed', snoozes = snoozes + 1, snoozed_until = ?, next_attempt_at = ?, updated_at = ? WHERE id = ? AND status NOT IN ('done','caregiver_confirmed','cancelled')",
      until, until, at, occId,
    )
  } else if (action === 'help' || action === 'unsure') {
    run("UPDATE task_occurrences SET status = 'needs_help', next_attempt_at = NULL, updated_at = ? WHERE id = ?", at, occId)
    for (const cg of caregiversWithPerm(p.id, 'alerts')) {
      const lang = asLang(one<any>('SELECT language FROM users WHERE id = ?', cg)?.language)
      await notify({
        userId: cg,
        personId: p.id,
        type: 'task_help',
        title: (p.is_demo ? st(lang, 'demo_prefix') : '') + st(lang, 'task_help', { name: p.name, title: occ.title }),
        body: st(lang, 'help_body'),
        url: `/c/overview?occ=${occId}`,
        data: { occurrenceId: occId },
        ref: { type: 'occ_help', id: occId, attempt: at },
        push: { requireInteraction: true },
      })
    }
  } else if (action === 'caregiver_confirm') {
    if (actor?.role !== 'caregiver') throw new HttpError(403, 'forbidden')
    run(
      "UPDATE task_occurrences SET status = 'caregiver_confirmed', confirmed_at = ?, confirmed_by = ?, confirm_source = ?, next_attempt_at = NULL, updated_at = ? WHERE id = ?",
      at, actorId, source, at, occId,
    )
  } else if (action === 'remind') {
    if (actor?.role !== 'caregiver') throw new HttpError(403, 'forbidden')
    const lang = asLang(p.language)
    if (occ.status === 'missed' || occ.status === 'needs_help')
      run("UPDATE task_occurrences SET status = 'pending', next_attempt_at = NULL, updated_at = ? WHERE id = ?", at, occId)
    const prefs = getPrefs(p.id)
    await notify({
      userId: p.id,
      personId: p.id,
      type: 'reminder',
      title: (p.is_demo ? st(lang, 'demo_prefix') : '') + st(lang, 'manual_title', { name: actor.name }),
      body: prefs.privateNotifications ? 'Memoro' : st(lang, 'reminder_body', { address: p.preferred_address || p.name, title: occ.title }) + (occ.category === 'medication' ? ' ' + st(lang, 'med_note') : ''),
      url: `/p/reminder/${occId}`,
      data: { occurrenceId: occId, manual: true },
      ref: { type: 'occ_manual', id: occId, attempt: at },
      push: {
        tag: `occ-${occId}`,
        renotify: true,
        requireInteraction: true,
        actionToken: issueActionToken(p.id, occId),
        actions: [
          { action: 'done', title: lang === 'en' ? 'Done' : lang === 'kk' ? 'Орындалды' : 'Сделано' },
          { action: 'snooze', title: lang === 'en' ? 'Later' : lang === 'kk' ? 'Кейінірек' : 'Позже' },
          { action: 'help', title: lang === 'en' ? 'I need help' : lang === 'kk' ? 'Көмек керек' : 'Нужна помощь' },
        ],
      },
    })
  } else if (action === 'reschedule') {
    if (actor?.role !== 'caregiver') throw new HttpError(403, 'forbidden')
    if (!opts.time || !/^\d{2}:\d{2}$/.test(opts.time)) throw new HttpError(400, 'bad_time')
    const date = localDate(occ.scheduled_at, p.timezone)
    let ts = zonedToUtc(date, opts.time, p.timezone)
    if (ts < at) ts = zonedToUtc(localDate(at, p.timezone), opts.time, p.timezone)
    run(
      "UPDATE task_occurrences SET scheduled_at = ?, next_attempt_at = ?, status = 'scheduled', attempts = 0, snoozes = 0, escalated_at = NULL, updated_at = ? WHERE id = ?",
      ts, ts, at, occId,
    )
  }
  run('INSERT INTO task_confirmations (id, occurrence_id, user_id, action, source, note, created_at) VALUES (?,?,?,?,?,?,?)', id(), occId, actorId, action, source, opts.note || null, at)
  logActivity(p.id, actorId, `task_${action}`, { occurrenceId: occId, title: occ.title, source, category: occ.category })

  if (action === 'done') {
    // Quiet in-app note for family (no push noise for routine confirmations).
    for (const cg of caregiversWithPerm(p.id, 'activity')) {
      const lang = asLang(one<any>('SELECT language FROM users WHERE id = ?', cg)?.language)
      run(
        'INSERT INTO notifications (id, user_id, person_id, type, title, body, data, created_at) VALUES (?,?,?,?,?,?,?,?)',
        id(), cg, p.id, 'task_done', st(lang, 'task_done', { name: p.name, title: occ.title }), '', JSON.stringify({ occurrenceId: occId }), at,
      )
    }
  }
  broadcastChange(p.id, ['today', 'activity', 'notifications'], { occurrenceId: occId, action })
  return one('SELECT * FROM task_occurrences WHERE id = ?', occId)
}
