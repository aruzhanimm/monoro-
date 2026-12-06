import { Router, type Request } from 'express'
import { writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { one, all, run, id, now, j, logActivity } from '../db.ts'
import { HttpError, signedFileUrl, verifyFileSig, verifyActionToken } from '../auth.ts'
import { resolvePerson, caregiversWithPerm, householdUserIds } from '../access.ts'
import { broadcastChange, sendTo } from '../realtime.ts'
import { notify, vapid } from '../push.ts'
import { getPrefs, savePrefs, MODE_PRESETS, type Mode } from '../prefs.ts'
import { materialize, rebuildTask, occursOn, type Task } from '../engine/occurrences.ts'
import { actOnOccurrence, type OccAction } from '../engine/reminders.ts'
import { asLang, st, fmtTime, fmtDate, relPhrase } from '../i18n.ts'
import { localDate, addDays, zonedToUtc } from '../time.ts'
import { config } from '../config.ts'
import { publicUser } from './auth.ts'
import { localizeDemoData } from '../seed/demo.ts'

export const dataRouter = Router()
export const publicDataRouter = Router()

function householdData<T>(req: Request, personId: string, payload: T): T {
  const demo = personId === req.user!.id ? req.user!.is_demo : one<{ is_demo: number }>('SELECT is_demo FROM users WHERE id = ?', personId)?.is_demo
  return demo ? localizeDemoData(payload, asLang(req.user!.language)) : payload
}

const tzOf = (personId: string) => one<{ timezone: string }>('SELECT timezone FROM users WHERE id = ?', personId)?.timezone || 'Asia/Almaty'
const str = (v: unknown, max = 500) => (v === undefined || v === null ? null : String(v).slice(0, max))

// ---------------- serializers ----------------
export function familyOut(r: any) {
  return {
    id: r.id,
    name: r.name,
    relation: r.relation,
    description: r.description,
    importantInfo: r.important_info,
    phone: r.phone,
    photo: signedFileUrl(r.photo),
    voiceUrl: signedFileUrl(r.voice_file),
    voiceNote: r.voice_note,
    linkedUserId: r.linked_user_id,
    updatedAt: r.updated_at,
  }
}
export function memoryOut(r: any) {
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    dateLabel: r.date_label,
    dateSort: r.date_sort,
    photo: signedFileUrl(r.photo),
    audioUrl: signedFileUrl(r.audio_file),
    participants: j<string[]>(r.participants, []),
    confirmed: !!r.confirmed,
    createdAt: r.created_at,
  }
}
export function eventOut(r: any) {
  const host = r.host_member_id ? one<any>('SELECT * FROM family_members WHERE id = ?', r.host_member_id) : null
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    kind: r.kind,
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    location: r.location,
    participants: j<string[]>(r.participants, []),
    host: host ? familyOut(host) : null,
    status: r.status,
    remindBeforeMin: r.remind_before_min,
    createdBy: r.created_by,
    updatedAt: r.updated_at,
  }
}
export function taskOut(t: any) {
  return {
    id: t.id,
    title: t.title,
    description: t.description,
    category: t.category,
    priority: t.priority,
    time: t.time,
    startDate: t.start_date,
    recurrence: t.recurrence,
    weekdays: j<number[]>(t.weekdays, []),
    photo: signedFileUrl(t.photo),
    voiceReminder: !!t.voice_reminder,
    repeatIntervalMin: t.repeat_interval_min,
    maxRepeats: t.max_repeats,
    escalate: !!t.escalate,
    routineId: t.routine_id,
    active: !!t.active,
    createdBy: t.created_by,
    createdByName: t.created_by ? one<any>('SELECT name FROM users WHERE id = ?', t.created_by)?.name : null,
  }
}
export function occOut(o: any) {
  return {
    id: o.id,
    taskId: o.task_id,
    scheduledAt: o.scheduled_at,
    localDate: o.local_date,
    status: o.status,
    attempts: o.attempts,
    snoozes: o.snoozes,
    nextAttemptAt: o.next_attempt_at,
    escalatedAt: o.escalated_at,
    confirmedAt: o.confirmed_at,
    confirmedBy: o.confirmed_by,
    confirmedByName: o.confirmed_by ? one<any>('SELECT name FROM users WHERE id = ?', o.confirmed_by)?.name : null,
    confirmSource: o.confirm_source,
    task: o.title !== undefined ? taskOut({ ...o, id: o.task_id }) : undefined,
  }
}

function occQuery(personId: string, date: string) {
  return all<any>(
    `SELECT o.*, t.title, t.description, t.category, t.priority, t.time, t.start_date, t.recurrence, t.weekdays, t.photo,
            t.voice_reminder, t.repeat_interval_min, t.max_repeats, t.escalate, t.routine_id, t.active, t.created_by
       FROM task_occurrences o JOIN tasks t ON t.id = o.task_id
      WHERE o.person_id = ? AND o.local_date = ? AND o.status != 'cancelled' ORDER BY o.scheduled_at`,
    personId, date,
  )
}

// ---------------- files (private, signed URLs) ----------------
const MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
  'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/x-m4a': 'm4a',
}
export function saveDataUrl(personId: string, userId: string, dataUrl: string): string {
  const m = /^data:([\w/+.-]+)(?:;[\w=-]+)*;base64,(.+)$/s.exec(String(dataUrl || ''))
  if (!m) throw new HttpError(400, 'bad_file')
  const mime = m[1].toLowerCase()
  const ext = MIME_EXT[mime]
  if (!ext) throw new HttpError(415, 'unsupported_type')
  const buf = Buffer.from(m[2], 'base64')
  if (buf.length > 8 * 1024 * 1024) throw new HttpError(413, 'too_large')
  const fid = id()
  const path = `${fid}.${ext}`
  writeFileSync(join(config.dataDir, 'uploads', path), buf)
  run('INSERT INTO files (id, person_id, mime, path, size, created_by, created_at) VALUES (?,?,?,?,?,?,?)', fid, personId, mime, path, buf.length, userId, now())
  return fid
}
dataRouter.post('/files', (req, res) => {
  const personId = resolvePerson(req)
  const fid = saveDataUrl(personId, req.user!.id, req.body?.dataUrl)
  res.json({ id: fid, url: signedFileUrl(fid) })
})
publicDataRouter.get('/files/:id', (req, res) => {
  if (!verifyFileSig(req.params.id, String(req.query.exp || ''), String(req.query.sig || ''))) throw new HttpError(403, 'bad_signature')
  const f = one<any>('SELECT * FROM files WHERE id = ?', req.params.id)
  const p = f && join(config.dataDir, 'uploads', f.path)
  if (!f || !existsSync(p)) throw new HttpError(404, 'not_found')
  res.setHeader('Content-Type', f.mime)
  res.setHeader('Cache-Control', 'private, max-age=3600')
  res.sendFile(p)
})

// ---------------- person profile (for caregivers too) ----------------
dataRouter.get('/person', (req, res) => {
  const personId = resolvePerson(req)
  res.json(householdData(req, personId, { person: publicUser(personId) }))
})
dataRouter.patch('/person', (req, res) => {
  const personId = resolvePerson(req, 'settings')
  const p = req.body?.profile || {}
  const map: Record<string, string> = {
    preferredAddress: 'preferred_address', birthDate: 'birth_date', about: 'about',
    trustedContactName: 'trusted_contact_name', trustedContactPhone: 'trusted_contact_phone',
  }
  for (const [k, col] of Object.entries(map)) if (p[k] !== undefined) run(`UPDATE user_profiles SET ${col} = ? WHERE user_id = ?`, str(p[k]), personId)
  if (Array.isArray(p.habits)) run('UPDATE user_profiles SET habits = ? WHERE user_id = ?', JSON.stringify(p.habits.slice(0, 30)), personId)
  if (Array.isArray(p.hobbies)) run('UPDATE user_profiles SET hobbies = ? WHERE user_id = ?', JSON.stringify(p.hobbies.slice(0, 30)), personId)
  if (req.body?.photo !== undefined) run('UPDATE users SET photo = ? WHERE id = ?', req.body.photo || null, personId)
  logActivity(personId, req.user!.id, 'profile_updated', {})
  broadcastChange(personId, ['person'])
  res.json({ person: publicUser(personId) })
})

// ---------------- preferences / support profile ----------------
dataRouter.get('/prefs', (req, res) => {
  const personId = resolvePerson(req)
  res.json({ prefs: getPrefs(personId), presets: MODE_PRESETS })
})
dataRouter.patch('/prefs', async (req, res) => {
  const personId = resolvePerson(req, 'settings')
  const before = getPrefs(personId)
  const patch = { ...(req.body?.patch || {}) }
  if (patch.applyPreset && MODE_PRESETS[patch.applyPreset as Mode]) Object.assign(patch, MODE_PRESETS[patch.applyPreset as Mode])
  delete patch.applyPreset
  const prefs = savePrefs(personId, patch, req.user!.id)
  const changed = Object.keys(patch).filter((k) => JSON.stringify((before as any)[k]) !== JSON.stringify((prefs as any)[k]))
  if (changed.length) logActivity(personId, req.user!.id, 'settings_changed', { changed, byCaregiver: req.user!.id !== personId })
  broadcastChange(personId, ['prefs'], { by: req.user!.id })
  res.json({ prefs })
})

// ---------------- today / calendar ----------------
dataRouter.get('/today', (req, res) => {
  const personId = resolvePerson(req)
  const tz = tzOf(personId)
  materialize(personId, tz)
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date)) ? String(req.query.date) : localDate(now(), tz)
  const start = zonedToUtc(date, '00:00', tz)
  const end = zonedToUtc(addDays(date, 1), '00:00', tz)
  const occ = occQuery(personId, date).map(occOut)
  const events = all<any>(
    "SELECT * FROM scheduled_events WHERE person_id = ? AND starts_at >= ? AND starts_at < ? AND status != 'cancelled' ORDER BY starts_at",
    personId, start, end,
  ).map(eventOut)
  const upcoming = all<any>(
    "SELECT * FROM scheduled_events WHERE person_id = ? AND starts_at >= ? AND status != 'cancelled' ORDER BY starts_at LIMIT 5",
    personId, now() - 60 * 60 * 1000,
  ).map(eventOut)
  const counts = {
    total: occ.length,
    done: occ.filter((o) => o.status === 'done' || o.status === 'caregiver_confirmed').length,
    open: occ.filter((o) => ['scheduled', 'pending', 'snoozed'].includes(o.status)).length,
    attention: occ.filter((o) => ['missed', 'needs_help'].includes(o.status)).length,
  }
  res.json(householdData(req, personId, { date, timezone: tz, now: now(), occurrences: occ, events, upcoming, counts }))
})

dataRouter.get('/calendar', (req, res) => {
  const personId = resolvePerson(req)
  const tz = tzOf(personId)
  materialize(personId, tz)
  const from = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.from)) ? String(req.query.from) : localDate(now(), tz)
  const days = Math.min(42, Math.max(1, Number(req.query.days) || 7))
  const tasks = all<Task>('SELECT * FROM tasks WHERE person_id = ? AND active = 1', personId)
  const out: any[] = []
  for (let i = 0; i < days; i++) {
    const date = addDays(from, i)
    const real = occQuery(personId, date).map(occOut)
    const realTaskIds = new Set(real.map((o) => o.taskId))
    const virtual = tasks
      .filter((t) => occursOn(t, date) && !realTaskIds.has(t.id))
      .map((t) => ({ id: `v:${t.id}:${date}`, taskId: t.id, scheduledAt: zonedToUtc(date, t.time, tz), localDate: date, status: 'scheduled', virtual: true, task: taskOut(t) }))
    const start = zonedToUtc(date, '00:00', tz)
    const end = zonedToUtc(addDays(date, 1), '00:00', tz)
    const events = all<any>(
      "SELECT * FROM scheduled_events WHERE person_id = ? AND starts_at >= ? AND starts_at < ? AND status != 'cancelled' ORDER BY starts_at",
      personId, start, end,
    ).map(eventOut)
    out.push({ date, occurrences: [...real, ...virtual].sort((a, b) => a.scheduledAt - b.scheduledAt), events })
  }
  res.json(householdData(req, personId, { timezone: tz, days: out }))
})

// ---------------- tasks ----------------
const CATEGORIES = ['medication', 'meal', 'water', 'walk', 'meeting', 'doctor', 'rest', 'chores', 'personal']
function taskFields(b: any) {
  const f: Record<string, any> = {}
  if (b.title !== undefined) f.title = str(b.title, 120)
  if (b.description !== undefined) f.description = str(b.description, 600)
  if (b.category !== undefined) f.category = CATEGORIES.includes(b.category) ? b.category : 'personal'
  if (b.priority !== undefined) f.priority = ['low', 'normal', 'high'].includes(b.priority) ? b.priority : 'normal'
  if (b.time !== undefined) {
    if (!/^\d{2}:\d{2}$/.test(b.time)) throw new HttpError(400, 'bad_time')
    f.time = b.time
  }
  if (b.startDate !== undefined) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.startDate)) throw new HttpError(400, 'bad_date')
    f.start_date = b.startDate
  }
  if (b.recurrence !== undefined) f.recurrence = ['none', 'daily', 'weekly'].includes(b.recurrence) ? b.recurrence : 'none'
  if (b.weekdays !== undefined) f.weekdays = JSON.stringify((b.weekdays || []).filter((d: number) => d >= 0 && d <= 6))
  if (b.photo !== undefined) f.photo = b.photo || null
  if (b.voiceReminder !== undefined) f.voice_reminder = b.voiceReminder ? 1 : 0
  if (b.repeatIntervalMin !== undefined) f.repeat_interval_min = b.repeatIntervalMin === null ? null : Math.min(240, Math.max(0.5, Number(b.repeatIntervalMin)))
  if (b.maxRepeats !== undefined) f.max_repeats = b.maxRepeats === null ? null : Math.min(5, Math.max(0, Math.round(Number(b.maxRepeats))))
  if (b.escalate !== undefined) f.escalate = b.escalate ? 1 : 0
  if (b.routineId !== undefined) f.routine_id = b.routineId || null
  return f
}

export function createTask(personId: string, actorId: string, b: any) {
  const tz = tzOf(personId)
  const f = taskFields(b)
  if (!f.title) throw new HttpError(400, 'title_required')
  if (!f.time) throw new HttpError(400, 'time_required')
  const tid = id()
  const t = now()
  run(
    `INSERT INTO tasks (id, person_id, title, description, category, priority, time, start_date, recurrence, weekdays, photo, voice_reminder,
       repeat_interval_min, max_repeats, escalate, routine_id, active, created_by, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?,?)`,
    tid, personId, f.title, f.description ?? null, f.category ?? 'personal', f.priority ?? 'normal', f.time,
    f.start_date ?? localDate(t, tz), f.recurrence ?? 'none', f.weekdays ?? '[]', f.photo ?? null, f.voice_reminder ?? 1,
    f.repeat_interval_min ?? null, f.max_repeats ?? null, f.escalate ?? 1, f.routine_id ?? null, actorId, t, t,
  )
  materialize(personId, tz)
  logActivity(personId, actorId, 'task_created', { taskId: tid, title: f.title })
  broadcastChange(personId, ['today', 'calendar', 'tasks', 'activity'])
  return one<any>('SELECT * FROM tasks WHERE id = ?', tid)
}

dataRouter.get('/tasks', (req, res) => {
  const personId = resolvePerson(req)
  res.json(householdData(req, personId, { tasks: all<any>('SELECT * FROM tasks WHERE person_id = ? AND active = 1 ORDER BY time', personId).map(taskOut) }))
})
dataRouter.post('/tasks', (req, res) => {
  const personId = resolvePerson(req, 'schedule')
  if (req.body?.photo && !one("SELECT id FROM files WHERE id = ? AND person_id = ? AND mime LIKE 'image/%'", req.body.photo, personId)) {
    throw new HttpError(404, 'not_found')
  }
  res.json({ task: taskOut(createTask(personId, req.user!.id, req.body || {})) })
})
dataRouter.patch('/tasks/:id', (req, res) => {
  const personId = resolvePerson(req, 'schedule')
  const t = one<any>('SELECT * FROM tasks WHERE id = ? AND person_id = ?', req.params.id, personId)
  if (!t) throw new HttpError(404, 'not_found')
  const f = taskFields(req.body || {})
  if (f.photo && !one("SELECT id FROM files WHERE id = ? AND person_id = ? AND mime LIKE 'image/%'", f.photo, personId)) {
    throw new HttpError(404, 'not_found')
  }
  const cols = Object.keys(f)
  if (cols.length) run(`UPDATE tasks SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = ? WHERE id = ?`, ...cols.map((c) => f[c]), now(), t.id)
  rebuildTask(t.id, tzOf(personId))
  logActivity(personId, req.user!.id, 'task_updated', { taskId: t.id, title: f.title || t.title, changed: cols })
  broadcastChange(personId, ['today', 'calendar', 'tasks', 'activity'])
  res.json({ task: taskOut(one('SELECT * FROM tasks WHERE id = ?', t.id)) })
})
dataRouter.delete('/tasks/:id', (req, res) => {
  const personId = resolvePerson(req, 'schedule')
  const t = one<any>('SELECT * FROM tasks WHERE id = ? AND person_id = ?', req.params.id, personId)
  if (!t) throw new HttpError(404, 'not_found')
  run('UPDATE tasks SET active = 0, updated_at = ? WHERE id = ?', now(), t.id)
  // Cancel anything not yet confirmed so no further reminders fire.
  run("UPDATE task_occurrences SET status = 'cancelled', next_attempt_at = NULL, updated_at = ? WHERE task_id = ? AND status IN ('scheduled','pending','snoozed')", now(), t.id)
  logActivity(personId, req.user!.id, 'task_deleted', { taskId: t.id, title: t.title })
  broadcastChange(personId, ['today', 'calendar', 'tasks', 'activity'])
  res.json({ ok: true })
})

dataRouter.get('/occurrences/:id', (req, res) => {
  const personId = resolvePerson(req)
  const o = one<any>(
    `SELECT o.*, t.title, t.description, t.category, t.priority, t.time, t.start_date, t.recurrence, t.weekdays, t.photo,
            t.voice_reminder, t.repeat_interval_min, t.max_repeats, t.escalate, t.routine_id, t.active, t.created_by
       FROM task_occurrences o JOIN tasks t ON t.id = o.task_id WHERE o.id = ? AND o.person_id = ?`,
    req.params.id, personId,
  )
  if (!o) throw new HttpError(404, 'not_found')
  const history = all<any>(
    'SELECT c.*, u.name FROM task_confirmations c LEFT JOIN users u ON u.id = c.user_id WHERE occurrence_id = ? ORDER BY created_at',
    o.id,
  )
  const reminders = all<any>('SELECT * FROM reminders WHERE ref_id = ? ORDER BY created_at', o.id)
  res.json(householdData(req, personId, { occurrence: occOut(o), history, reminders: reminders.map((r) => ({ ...r, detail: j(r.detail, {}) })) }))
})
dataRouter.post('/occurrences/:id/:action', async (req, res) => {
  const action = req.params.action as OccAction
  if (!['done', 'snooze', 'help', 'unsure', 'caregiver_confirm', 'remind', 'reschedule'].includes(action)) throw new HttpError(400, 'bad_action')
  const personId = resolvePerson(req, req.user!.role === 'caregiver' ? 'schedule' : undefined)
  const o = one<any>('SELECT person_id FROM task_occurrences WHERE id = ?', req.params.id)
  if (!o || o.person_id !== personId) throw new HttpError(404, 'not_found')
  if (req.user!.role === 'person' && ['caregiver_confirm', 'remind', 'reschedule'].includes(action)) throw new HttpError(403, 'forbidden')
  const r = await actOnOccurrence(req.params.id, req.user!.id, action, req.body?.source || 'app', { time: req.body?.time, note: req.body?.note })
  res.json({ occurrence: occOut(r) })
})

/** Called by the Service Worker from a notification action button — authenticated by a scoped action token. */
publicDataRouter.post('/push-action', async (req, res) => {
  const p = verifyActionToken(String(req.body?.token || ''))
  if (!p) throw new HttpError(401, 'bad_token')
  const action = String(req.body?.action || '')
  const user = one<any>('SELECT role FROM users WHERE id = ?', p.sub)
  const allowed = user?.role === 'caregiver' ? ['remind'] : ['done', 'snooze', 'help']
  if (!allowed.includes(action)) throw new HttpError(400, 'bad_action')
  const r = await actOnOccurrence(p.occ, p.sub, action as OccAction, 'notification')
  res.json({ ok: true, status: (r as any)?.status })
})

// ---------------- events / visits ----------------
function eventFields(b: any) {
  const f: Record<string, any> = {}
  if (b.title !== undefined) f.title = str(b.title, 120)
  if (b.description !== undefined) f.description = str(b.description, 600)
  if (b.kind !== undefined) f.kind = ['visit', 'appointment', 'doctor', 'call', 'personal', 'outing'].includes(b.kind) ? b.kind : 'personal'
  if (b.startsAt !== undefined) f.starts_at = Number(b.startsAt)
  if (b.endsAt !== undefined) f.ends_at = b.endsAt ? Number(b.endsAt) : null
  if (b.location !== undefined) f.location = str(b.location, 200)
  if (b.participants !== undefined) f.participants = JSON.stringify(b.participants || [])
  if (b.hostMemberId !== undefined) f.host_member_id = b.hostMemberId || null
  if (b.status !== undefined) f.status = ['planned', 'confirmed', 'cancelled'].includes(b.status) ? b.status : 'planned'
  if (b.remindBeforeMin !== undefined) f.remind_before_min = Math.max(0, Math.min(24 * 60, Number(b.remindBeforeMin) || 0))
  return f
}
async function announceEvent(personId: string, ev: any, changed: boolean) {
  const p = one<any>('SELECT id, language, timezone, is_demo FROM users WHERE id = ?', personId)
  const lang = asLang(p.language)
  const host = ev.host_member_id ? one<any>('SELECT name, relation FROM family_members WHERE id = ?', ev.host_member_id) : null
  const isToday = localDate(ev.starts_at, p.timezone) === localDate(now(), p.timezone)
  const isTomorrow = localDate(ev.starts_at, p.timezone) === addDays(localDate(now(), p.timezone), 1)
  const day = isToday ? st(lang, 'today') : isTomorrow ? st(lang, 'tomorrow') : fmtDate(ev.starts_at, p.timezone, lang)
  const when = `${day} ${st(lang, 'at')} ${fmtTime(ev.starts_at, p.timezone, lang)}`
  const body = host ? st(lang, 'event_visit', { when, who: relPhrase(host.relation, host.name, lang) }) : st(lang, 'event_generic', { when, title: ev.title })
  await notify({
    userId: personId,
    personId,
    type: 'event',
    title: (p.is_demo ? st(lang, 'demo_prefix') : '') + st(lang, changed ? 'event_changed_title' : 'event_new_title'),
    body: body.charAt(0).toUpperCase() + body.slice(1),
    url: `/p/event/${ev.id}`,
    data: { eventId: ev.id },
    push: { tag: `ev-${ev.id}`, renotify: true },
  })
}
dataRouter.get('/events', (req, res) => {
  const personId = resolvePerson(req)
  const from = Number(req.query.from) || now() - 24 * 3600 * 1000
  res.json(householdData(req, personId, { events: all<any>('SELECT * FROM scheduled_events WHERE person_id = ? AND starts_at >= ? ORDER BY starts_at LIMIT 100', personId, from).map(eventOut) }))
})
dataRouter.get('/events/:id', (req, res) => {
  const personId = resolvePerson(req)
  const e = one<any>('SELECT * FROM scheduled_events WHERE id = ? AND person_id = ?', req.params.id, personId)
  if (!e) throw new HttpError(404, 'not_found')
  res.json(householdData(req, personId, { event: eventOut(e) }))
})
dataRouter.post('/events', async (req, res) => {
  const personId = resolvePerson(req, 'schedule')
  const f = eventFields(req.body || {})
  if (!f.title || !f.starts_at) throw new HttpError(400, 'title_and_time_required')
  const eid = id()
  run(
    `INSERT INTO scheduled_events (id, person_id, title, description, kind, starts_at, ends_at, location, participants, host_member_id, status, remind_before_min, created_by, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    eid, personId, f.title, f.description ?? null, f.kind ?? 'visit', f.starts_at, f.ends_at ?? null, f.location ?? null, f.participants ?? '[]',
    f.host_member_id ?? null, f.status ?? 'planned', f.remind_before_min ?? 60, req.user!.id, now(), now(),
  )
  const ev = one<any>('SELECT * FROM scheduled_events WHERE id = ?', eid)
  logActivity(personId, req.user!.id, 'event_created', { eventId: eid, title: f.title })
  if (req.user!.id !== personId) await announceEvent(personId, ev, false)
  broadcastChange(personId, ['today', 'calendar', 'events', 'activity'], { eventId: eid, kind: 'event_created' })
  res.json({ event: eventOut(ev) })
})
dataRouter.patch('/events/:id', async (req, res) => {
  const personId = resolvePerson(req, 'schedule')
  const e = one<any>('SELECT * FROM scheduled_events WHERE id = ? AND person_id = ?', req.params.id, personId)
  if (!e) throw new HttpError(404, 'not_found')
  const f = eventFields(req.body || {})
  if (f.starts_at && f.starts_at !== e.starts_at) f.reminded_at = null
  const cols = Object.keys(f)
  if (cols.length) run(`UPDATE scheduled_events SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = ? WHERE id = ?`, ...cols.map((c) => f[c]), now(), e.id)
  const ev = one<any>('SELECT * FROM scheduled_events WHERE id = ?', e.id)
  logActivity(personId, req.user!.id, 'event_updated', { eventId: e.id, title: ev.title, changed: cols })
  if (req.user!.id !== personId && (f.starts_at || f.status === 'cancelled')) await announceEvent(personId, ev, true)
  broadcastChange(personId, ['today', 'calendar', 'events', 'activity'], { eventId: e.id, kind: 'event_updated' })
  res.json({ event: eventOut(ev) })
})
dataRouter.delete('/events/:id', (req, res) => {
  const personId = resolvePerson(req, 'schedule')
  const e = one<any>('SELECT * FROM scheduled_events WHERE id = ? AND person_id = ?', req.params.id, personId)
  if (!e) throw new HttpError(404, 'not_found')
  run('DELETE FROM scheduled_events WHERE id = ?', e.id)
  logActivity(personId, req.user!.id, 'event_deleted', { title: e.title })
  broadcastChange(personId, ['today', 'calendar', 'events', 'activity'])
  res.json({ ok: true })
})

// ---------------- family members ----------------
function familyFields(b: any) {
  const f: Record<string, any> = {}
  if (b.name !== undefined) f.name = str(b.name, 60)
  if (b.relation !== undefined) f.relation = str(b.relation, 30)
  if (b.description !== undefined) f.description = str(b.description, 600)
  if (b.importantInfo !== undefined) f.important_info = str(b.importantInfo, 600)
  if (b.phone !== undefined) f.phone = str(b.phone, 30)
  if (b.photo !== undefined) f.photo = b.photo || null
  if (b.voiceFile !== undefined) f.voice_file = b.voiceFile || null
  if (b.voiceNote !== undefined) f.voice_note = str(b.voiceNote, 600)
  if (b.sort !== undefined) f.sort = Number(b.sort) || 0
  return f
}
dataRouter.get('/family', (req, res) => {
  const personId = resolvePerson(req)
  const tz = tzOf(personId)
  const members = all<any>('SELECT * FROM family_members WHERE person_id = ? ORDER BY sort, name', personId).map((m) => {
    const next = one<any>(
      "SELECT * FROM scheduled_events WHERE person_id = ? AND host_member_id = ? AND starts_at > ? AND status != 'cancelled' ORDER BY starts_at LIMIT 1",
      personId, m.id, now(),
    )
    return { ...familyOut(m), nextEvent: next ? eventOut(next) : null }
  })
  res.json(householdData(req, personId, { members, timezone: tz }))
})
dataRouter.get('/family/:id', (req, res) => {
  const personId = resolvePerson(req)
  const m = one<any>('SELECT * FROM family_members WHERE id = ? AND person_id = ?', req.params.id, personId)
  if (!m) throw new HttpError(404, 'not_found')
  const memories = all<any>("SELECT * FROM memories WHERE person_id = ? AND confirmed = 1 AND participants LIKE ? ORDER BY date_sort DESC", personId, `%${m.id}%`).map(memoryOut)
  const next = one<any>(
    "SELECT * FROM scheduled_events WHERE person_id = ? AND host_member_id = ? AND starts_at > ? AND status != 'cancelled' ORDER BY starts_at LIMIT 1",
    personId, m.id, now(),
  )
  res.json(householdData(req, personId, { member: { ...familyOut(m), nextEvent: next ? eventOut(next) : null }, memories }))
})
dataRouter.post('/family', (req, res) => {
  const personId = resolvePerson(req, 'family')
  const f = familyFields(req.body || {})
  if (!f.name || !f.relation) throw new HttpError(400, 'name_and_relation_required')
  const fid = id()
  run(
    'INSERT INTO family_members (id, person_id, name, relation, description, important_info, phone, photo, voice_file, voice_note, sort, created_by, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
    fid, personId, f.name, f.relation, f.description ?? null, f.important_info ?? null, f.phone ?? null, f.photo ?? null, f.voice_file ?? null, f.voice_note ?? null, f.sort ?? 0, req.user!.id, now(),
  )
  logActivity(personId, req.user!.id, 'family_added', { memberId: fid, name: f.name })
  broadcastChange(personId, ['family', 'activity'])
  res.json({ member: familyOut(one('SELECT * FROM family_members WHERE id = ?', fid)) })
})
dataRouter.patch('/family/:id', (req, res) => {
  const personId = resolvePerson(req, 'family')
  const m = one<any>('SELECT * FROM family_members WHERE id = ? AND person_id = ?', req.params.id, personId)
  if (!m) throw new HttpError(404, 'not_found')
  const f = familyFields(req.body || {})
  const cols = Object.keys(f)
  if (cols.length) run(`UPDATE family_members SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = ? WHERE id = ?`, ...cols.map((c) => f[c]), now(), m.id)
  logActivity(personId, req.user!.id, 'family_updated', { memberId: m.id, name: f.name || m.name, changed: cols })
  broadcastChange(personId, ['family', 'activity'])
  res.json({ member: familyOut(one('SELECT * FROM family_members WHERE id = ?', m.id)) })
})
dataRouter.delete('/family/:id', (req, res) => {
  const personId = resolvePerson(req, 'family')
  const m = one<any>('SELECT * FROM family_members WHERE id = ? AND person_id = ?', req.params.id, personId)
  if (!m) throw new HttpError(404, 'not_found')
  run('DELETE FROM family_members WHERE id = ?', m.id)
  logActivity(personId, req.user!.id, 'family_deleted', { name: m.name })
  broadcastChange(personId, ['family', 'activity'])
  res.json({ ok: true })
})

// ---------------- memories ----------------
dataRouter.get('/memories', (req, res) => {
  const personId = resolvePerson(req)
  res.json(householdData(req, personId, { memories: all<any>('SELECT * FROM memories WHERE person_id = ? ORDER BY date_sort DESC, created_at DESC', personId).map(memoryOut) }))
})
dataRouter.post('/memories', (req, res) => {
  const personId = resolvePerson(req, 'family')
  const b = req.body || {}
  if (!b.title) throw new HttpError(400, 'title_required')
  const mid = id()
  run(
    'INSERT INTO memories (id, person_id, title, description, date_label, date_sort, photo, audio_file, participants, confirmed, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
    mid, personId, str(b.title, 120), str(b.description, 1500), str(b.dateLabel, 60), str(b.dateSort, 10), b.photo || null, b.audioFile || null,
    JSON.stringify(b.participants || []), req.user!.role === 'caregiver' ? 1 : 0, req.user!.id, now(),
  )
  logActivity(personId, req.user!.id, 'memory_added', { memoryId: mid, title: b.title })
  broadcastChange(personId, ['memories', 'activity'])
  res.json({ memory: memoryOut(one('SELECT * FROM memories WHERE id = ?', mid)) })
})
dataRouter.patch('/memories/:id', (req, res) => {
  const personId = resolvePerson(req, 'family')
  const m = one<any>('SELECT * FROM memories WHERE id = ? AND person_id = ?', req.params.id, personId)
  if (!m) throw new HttpError(404, 'not_found')
  const b = req.body || {}
  const f: Record<string, any> = {}
  if (b.title !== undefined) f.title = str(b.title, 120)
  if (b.description !== undefined) f.description = str(b.description, 1500)
  if (b.dateLabel !== undefined) f.date_label = str(b.dateLabel, 60)
  if (b.dateSort !== undefined) f.date_sort = str(b.dateSort, 10)
  if (b.photo !== undefined) f.photo = b.photo || null
  if (b.audioFile !== undefined) f.audio_file = b.audioFile || null
  if (b.participants !== undefined) f.participants = JSON.stringify(b.participants || [])
  if (b.confirmed !== undefined && req.user!.role === 'caregiver') f.confirmed = b.confirmed ? 1 : 0
  const cols = Object.keys(f)
  if (cols.length) run(`UPDATE memories SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, ...cols.map((c) => f[c]), m.id)
  broadcastChange(personId, ['memories'])
  res.json({ memory: memoryOut(one('SELECT * FROM memories WHERE id = ?', m.id)) })
})
dataRouter.delete('/memories/:id', (req, res) => {
  const personId = resolvePerson(req, 'family')
  run('DELETE FROM memories WHERE id = ? AND person_id = ?', req.params.id, personId)
  broadcastChange(personId, ['memories'])
  res.json({ ok: true })
})

// ---------------- guided routines ----------------
function routineOut(r: any) {
  return { id: r.id, title: r.title, icon: r.icon, steps: all<any>('SELECT id, idx, text, icon, photo FROM routine_steps WHERE routine_id = ? ORDER BY idx', r.id).map((s) => ({ ...s, photo: signedFileUrl(s.photo) })) }
}
dataRouter.get('/routines', (req, res) => {
  const personId = resolvePerson(req)
  res.json(householdData(req, personId, { routines: all<any>('SELECT * FROM guided_routines WHERE person_id = ? ORDER BY created_at', personId).map(routineOut) }))
})
dataRouter.get('/routines/:id', (req, res) => {
  const personId = resolvePerson(req)
  const r = one<any>('SELECT * FROM guided_routines WHERE id = ? AND person_id = ?', req.params.id, personId)
  if (!r) throw new HttpError(404, 'not_found')
  res.json(householdData(req, personId, { routine: routineOut(r) }))
})
function saveSteps(rid: string, steps: any[]) {
  run('DELETE FROM routine_steps WHERE routine_id = ?', rid)
  steps.slice(0, 20).forEach((s, i) => {
    const text = typeof s === 'string' ? s : s?.text
    if (text) run('INSERT INTO routine_steps (id, routine_id, idx, text, icon) VALUES (?,?,?,?,?)', id(), rid, i, String(text).slice(0, 200), s?.icon || null)
  })
}
dataRouter.post('/routines', (req, res) => {
  const personId = resolvePerson(req, 'schedule')
  const b = req.body || {}
  if (!b.title) throw new HttpError(400, 'title_required')
  const rid = id()
  run('INSERT INTO guided_routines (id, person_id, title, icon, created_by, created_at) VALUES (?,?,?,?,?,?)', rid, personId, str(b.title, 80), b.icon || 'sun', req.user!.id, now())
  saveSteps(rid, b.steps || [])
  broadcastChange(personId, ['routines'])
  res.json({ routine: routineOut(one('SELECT * FROM guided_routines WHERE id = ?', rid)) })
})
dataRouter.patch('/routines/:id', (req, res) => {
  const personId = resolvePerson(req, 'schedule')
  const r = one<any>('SELECT * FROM guided_routines WHERE id = ? AND person_id = ?', req.params.id, personId)
  if (!r) throw new HttpError(404, 'not_found')
  if (req.body?.title) run('UPDATE guided_routines SET title = ?, icon = ? WHERE id = ?', str(req.body.title, 80), req.body.icon || r.icon, r.id)
  if (Array.isArray(req.body?.steps)) saveSteps(r.id, req.body.steps)
  broadcastChange(personId, ['routines'])
  res.json({ routine: routineOut(one('SELECT * FROM guided_routines WHERE id = ?', r.id)) })
})
dataRouter.delete('/routines/:id', (req, res) => {
  const personId = resolvePerson(req, 'schedule')
  run('DELETE FROM guided_routines WHERE id = ? AND person_id = ?', req.params.id, personId)
  broadcastChange(personId, ['routines'])
  res.json({ ok: true })
})
dataRouter.post('/routines/:id/complete', (req, res) => {
  const personId = resolvePerson(req)
  const r = one<any>('SELECT * FROM guided_routines WHERE id = ? AND person_id = ?', req.params.id, personId)
  if (!r) throw new HttpError(404, 'not_found')
  logActivity(personId, req.user!.id, 'routine_completed', { routineId: r.id, title: r.title })
  broadcastChange(personId, ['activity'])
  res.json({ ok: true })
})

// ---------------- notifications & push ----------------
dataRouter.get('/notifications', (req, res) => {
  const rows = all<any>('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 80', req.user!.id)
  res.json(householdData(req, req.user!.id, { notifications: rows.map((r) => {
    const { voiceFile, ...data } = j<Record<string, any>>(r.data, {})
    return { id: r.id, type: r.type, title: r.title, body: r.body, data: { ...data, audioUrl: signedFileUrl(voiceFile) }, readAt: r.read_at, createdAt: r.created_at }
  }) }))
})
dataRouter.post('/notifications/read', (req, res) => {
  const ids: string[] = req.body?.ids || []
  if (ids.length) for (const nid of ids) run('UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ?', now(), nid, req.user!.id)
  else run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', now(), req.user!.id)
  res.json({ ok: true })
})
publicDataRouter.get('/push/vapid', (_req, res) => res.json({ publicKey: vapid.publicKey }))
dataRouter.get('/push/status', (req, res) => {
  const subs = all<any>('SELECT id, ua, created_at, last_ok_at, failures, endpoint FROM push_subscriptions WHERE user_id = ?', req.user!.id)
  res.json({ subscriptions: subs.map((s) => ({ ...s, endpoint: s.endpoint.slice(0, 40) + '…' })) })
})
dataRouter.post('/push/subscribe', (req, res) => {
  const s = req.body?.subscription
  if (!s?.endpoint || !s?.keys?.p256dh || !s?.keys?.auth) throw new HttpError(400, 'bad_subscription')
  if (!/^https:\/\//.test(s.endpoint)) throw new HttpError(400, 'bad_endpoint')
  run(
    `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, ua, created_at) VALUES (?,?,?,?,?,?,?)
     ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, ua = excluded.ua, failures = 0`,
    id(), req.user!.id, s.endpoint, s.keys.p256dh, s.keys.auth, String(req.headers['user-agent'] || '').slice(0, 200), now(),
  )
  res.json({ ok: true })
})
dataRouter.post('/push/unsubscribe', (req, res) => {
  run('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?', String(req.body?.endpoint || ''), req.user!.id)
  res.json({ ok: true })
})
dataRouter.post('/push/test', async (req, res) => {
  const u = req.user!
  const lang = asLang(u.language)
  const r = await notify({
    userId: u.id,
    personId: u.role === 'person' ? u.id : u.id,
    type: 'test',
    title: st(lang, 'test_title'),
    body: st(lang, 'test_body'),
    url: u.role === 'person' ? '/p/home' : '/c/overview',
    push: { tag: 'test' },
  })
  res.json(r)
})

// ---------------- contact / help requests ----------------
dataRouter.post('/help', async (req, res) => {
  const u = req.user!
  if (u.role !== 'person') throw new HttpError(403, 'forbidden')
  const kind = ['help', 'callback', 'message'].includes(req.body?.kind) ? req.body.kind : 'help'
  const message = str(req.body?.message, 300)
  const hid = id()
  run('INSERT INTO help_requests (id, person_id, kind, message, status, created_at) VALUES (?,?,?,?,?,?)', hid, u.id, kind, message, 'sent', now())
  logActivity(u.id, u.id, `contact_${kind}`, { message })
  const caregivers = caregiversWithPerm(u.id, 'alerts')
  let devices = 0
  let live = 0
  for (const cg of caregivers) {
    const lang = asLang(one<any>('SELECT language FROM users WHERE id = ?', cg)?.language)
    const r = await notify({
      userId: cg,
      personId: u.id,
      type: `contact_${kind}`,
      title: (u.is_demo ? st(lang, 'demo_prefix') : '') + st(lang, kind === 'help' ? 'help_title' : kind === 'callback' ? 'callback_title' : 'message_title', { name: u.name }),
      body: message || st(lang, 'help_body'),
      url: `/c/notifications?help=${hid}`,
      data: { helpId: hid },
      push: { requireInteraction: kind === 'help' },
    })
    devices += r.push
    live += r.realtime
  }
  // Honest delivery status: "sent" = stored on server; "delivered" = accepted by ≥1 push service or open app.
  const status = devices + live > 0 ? 'delivered' : 'sent'
  run('UPDATE help_requests SET status = ?, delivered_count = ? WHERE id = ?', status, devices + live, hid)
  broadcastChange(u.id, ['help', 'activity', 'notifications'])
  res.json({ id: hid, status, caregivers: caregivers.length, devices, live })
})
dataRouter.get('/help', (req, res) => {
  const personId = resolvePerson(req)
  const rows = all<any>('SELECT h.*, u.name AS seen_by_name FROM help_requests h LEFT JOIN users u ON u.id = h.seen_by WHERE h.person_id = ? ORDER BY h.created_at DESC LIMIT 30', personId)
  res.json({ requests: rows })
})
dataRouter.post('/help/:id/:action', (req, res) => {
  const personId = resolvePerson(req, 'alerts')
  const h = one<any>('SELECT * FROM help_requests WHERE id = ? AND person_id = ?', req.params.id, personId)
  if (!h) throw new HttpError(404, 'not_found')
  if (req.params.action === 'seen') run("UPDATE help_requests SET status = CASE WHEN status = 'resolved' THEN status ELSE 'seen' END, seen_by = ?, seen_at = ? WHERE id = ?", req.user!.id, now(), h.id)
  else if (req.params.action === 'resolve') run("UPDATE help_requests SET status = 'resolved', resolved_at = ?, seen_by = COALESCE(seen_by, ?), seen_at = COALESCE(seen_at, ?) WHERE id = ?", now(), req.user!.id, now(), h.id)
  else throw new HttpError(400, 'bad_action')
  broadcastChange(personId, ['help'])
  res.json({ ok: true })
})

// ---------------- activity log ----------------
dataRouter.get('/activity', (req, res) => {
  const personId = resolvePerson(req, req.user!.role === 'caregiver' ? 'activity' : undefined)
  const limit = Math.min(300, Number(req.query.limit) || 80)
  const rows = all<any>(
    'SELECT a.*, u.name AS actor_name, u.role AS actor_role FROM activity_logs a LEFT JOIN users u ON u.id = a.actor_id WHERE a.person_id = ? ORDER BY a.created_at DESC LIMIT ?',
    personId, limit,
  )
  res.json({ activity: rows.map((r) => ({ id: r.id, type: r.type, data: j(r.data, {}), actorName: r.actor_name, actorRole: r.actor_role, createdAt: r.created_at })) })
})

/** Interaction telemetry for the Adaptive Support Engine — only stored with explicit consent. */
dataRouter.post('/signals', (req, res) => {
  const u = req.user!
  if (u.role !== 'person') return res.json({ ok: false })
  if (!getPrefs(u.id).adaptiveConsent) return res.json({ ok: false, reason: 'no_consent' })
  const allowed = ['replay_audio', 'voice_used', 'text_used', 'hint_opened', 'misstap', 'back_nav', 'routine_step']
  const t = String(req.body?.type || '')
  if (!allowed.includes(t)) throw new HttpError(400, 'bad_signal')
  logActivity(u.id, u.id, `signal_${t}`, {})
  res.json({ ok: true })
})

export { householdUserIds, sendTo }
