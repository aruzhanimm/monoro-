import { Router } from 'express'
import { one, all, run, now, j } from '../db.ts'
import { HttpError, issueSession, requireAuth, rateLimit } from '../auth.ts'
import { resolvePerson } from '../access.ts'
import { config } from '../config.ts'
import { seedDemo, demoIds, DEMO, DEMO_REMINDER } from '../seed/demo.ts'
import { asLang } from '../i18n.ts'
import { tick, reminderNotification } from '../engine/reminders.ts'
import { createTask } from './data.ts'
import { localDate, localTime } from '../time.ts'
import { publicUser } from './auth.ts'
import { broadcastChange } from '../realtime.ts'

export const demoRouter = Router()

demoRouter.get('/info', (_req, res) => res.json({ enabled: config.demoEnabled, accounts: { person: DEMO.person.email, caregiver: DEMO.caregiver.email, password: DEMO.person.password } }))

demoRouter.post('/start', (req, res) => {
  if (!config.demoEnabled) throw new HttpError(404, 'demo_disabled')
  rateLimit(`demo:${req.ip}`, 30, 10 * 60 * 1000)
  const role = req.body?.role === 'caregiver' ? 'caregiver' : 'person'
  let ids = demoIds()
  if (!ids || req.body?.reset) ids = seedDemo(asLang(req.body?.lang), String(req.body?.timezone || 'Asia/Almaty'))
  const uid = role === 'person' ? ids.personId : ids.caregiverId
  if (req.body?.lang) run('UPDATE users SET language = ? WHERE id = ? AND is_demo = 1', asLang(req.body.lang), uid)
  const u = one<any>('SELECT token_version FROM users WHERE id = ?', uid)
  if (ids) broadcastChange(ids.personId, ['today', 'calendar', 'family', 'memories', 'prefs', 'activity', 'smarthome', 'notifications', 'person'])
  res.json({ token: issueSession(uid, u.token_version), user: publicUser(uid) })
})

function demoOnly(req: any) {
  if (!req.user?.is_demo) throw new HttpError(403, 'demo_only')
}

demoRouter.get('/reminder-preview', requireAuth, (req, res) => {
  demoOnly(req)
  const personId = resolvePerson(req, 'schedule')
  const p = demoRecipient(personId)
  res.json(reminderNotification(p, reminderExample(p.language), 1))
})

demoRouter.post('/reminder-preview', requireAuth, async (req, res) => {
  demoOnly(req)
  const personId = resolvePerson(req, 'schedule')
  const p = demoRecipient(personId)
  rateLimit(`demo-reminder:${req.user!.id}`, 10, 5 * 60_000)
  const at = now()
  const task = createTask(personId, req.user!.id, {
    ...reminderExample(p.language), time: localTime(at, p.timezone), startDate: localDate(at, p.timezone),
    recurrence: 'none', escalate: false,
  })
  const occurrence = one<{ id: string }>('SELECT id FROM task_occurrences WHERE task_id = ? AND local_date = ?', task.id, localDate(at, p.timezone))
  if (!occurrence) throw new HttpError(500, 'server_error')
  await tick(at)
  const delivery = one<{ detail: string }>("SELECT detail FROM reminders WHERE ref_id = ? AND ref_type = 'occ' AND attempt_no = 1", occurrence.id)
  res.json({ occurrenceId: occurrence.id, inApp: !!delivery, push: j<{ pushOk: number }>(delivery?.detail, { pushOk: 0 }).pushOk })
})

function demoRecipient(personId: string) {
  const person = one<{ id: string; name: string; language: string; timezone: string; is_demo: number; preferred_address: string | null }>(
    'SELECT u.id, u.name, u.language, u.timezone, u.is_demo, p.preferred_address FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id WHERE u.id = ? AND u.is_demo = 1',
    personId,
  )
  if (!person) throw new HttpError(403, 'demo_only')
  return person
}

function reminderExample(language: string) {
  const lang = asLang(language)
  return { title: DEMO_REMINDER.title[lang], description: DEMO_REMINDER.description[lang], category: 'personal', photo: DEMO_REMINDER.photo }
}

/** Demo helper: a one-off activity that fires in N seconds (instead of waiting for real time). */
demoRouter.post('/quick-task', requireAuth, async (req, res) => {
  demoOnly(req)
  const personId = resolvePerson(req, 'schedule')
  const tz = one<any>('SELECT timezone FROM users WHERE id = ?', personId).timezone
  const inSec = Math.min(600, Math.max(5, Number(req.body?.inSeconds) || 20))
  const at = now() + inSec * 1000
  const task = createTask(personId, req.user!.id, {
    title: String(req.body?.title || 'Demo').slice(0, 80),
    category: req.body?.category || 'water',
    time: localTime(at, tz),
    startDate: localDate(at, tz),
    recurrence: 'none',
    description: req.body?.description || null,
  })
  run("UPDATE task_occurrences SET scheduled_at = ?, next_attempt_at = ? WHERE task_id = ? AND status = 'scheduled'", at, at, task.id)
  res.json({ taskId: task.id, firesAt: at })
})

/** Demo helper: fire the next reminder step of an occurrence right now. */
demoRouter.post('/fire/:occId', requireAuth, async (req, res) => {
  demoOnly(req)
  const personId = resolvePerson(req)
  const o = one<any>("SELECT * FROM task_occurrences WHERE id = ? AND person_id = ? AND status IN ('scheduled','pending','snoozed')", req.params.occId, personId)
  if (!o) throw new HttpError(404, 'not_open')
  run('UPDATE task_occurrences SET next_attempt_at = ?, scheduled_at = MIN(scheduled_at, ?) WHERE id = ?', now(), now(), o.id)
  await tick()
  res.json({ occurrence: one('SELECT * FROM task_occurrences WHERE id = ?', o.id) })
})

demoRouter.get('/open', requireAuth, (req, res) => {
  demoOnly(req)
  const personId = resolvePerson(req)
  res.json({
    open: all<any>(
      "SELECT o.id, o.status, o.scheduled_at, o.attempts, t.title FROM task_occurrences o JOIN tasks t ON t.id = o.task_id WHERE o.person_id = ? AND o.status IN ('scheduled','pending','snoozed') AND o.local_date = ? ORDER BY o.scheduled_at",
      personId, localDate(now(), one<any>('SELECT timezone FROM users WHERE id = ?', personId).timezone),
    ),
  })
})
