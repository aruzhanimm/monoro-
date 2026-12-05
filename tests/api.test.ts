// Integration tests: run against a fresh in-temp-dir SQLite DB with the real Express app.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Server } from 'node:http'

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'esim-test-'))
process.env.NO_LISTEN = '1'
process.env.OPENAI_API_KEY = ''
process.env.GEMINI_API_KEY = ''
process.env.DEMO_ENABLED = '1'

const { app } = await import('../server/index.ts')
const { tick } = await import('../server/engine/reminders.ts')
const { db } = await import('../server/db.ts')
const { upgradeDemoPhotos } = await import('../server/seed/demo.ts')
const { config } = await import('../server/config.ts')
const { runTool } = await import('../server/ai/tools.ts')

let server: Server
let base = ''
before(async () => {
  server = app.listen(0)
  await new Promise((r) => server.once('listening', r))
  base = `http://127.0.0.1:${(server.address() as any).port}/api`
})
after(() => server.close())

async function call(path: string, opts: { token?: string; body?: any; method?: string } = {}) {
  const r = await fetch(base + path, {
    method: opts.method || (opts.body ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json', ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  })
  const text = await r.text()
  let json: any = null
  try {
    json = JSON.parse(text)
  } catch {}
  return { status: r.status, json }
}

async function register(role: 'person' | 'caregiver', email: string) {
  const r = await call('/auth/register', { body: { email, password: 'secret123', role, name: role === 'person' ? 'Gulnar' : 'Asel', language: 'ru', timezone: 'Asia/Almaty' } })
  assert.equal(r.status, 200, JSON.stringify(r.json))
  return r.json.token as string
}

let P = '' // person token
let C = '' // caregiver token
let X = '' // stranger caregiver

test('registration of both roles + validation', async () => {
  P = await register('person', 'p@test.kz')
  C = await register('caregiver', 'c@test.kz')
  X = await register('caregiver', 'x@test.kz')
  assert.equal((await call('/auth/register', { body: { email: 'p@test.kz', password: 'secret123', role: 'person', name: 'A' } })).json.error, 'email_taken')
  assert.equal((await call('/auth/register', { body: { email: 'bad', password: 'secret123', role: 'person', name: 'A' } })).json.error, 'invalid_email')
  assert.equal((await call('/auth/register', { body: { email: 'y@t.kz', password: '1', role: 'person', name: 'A' } })).json.error, 'weak_password')
  assert.equal((await call('/auth/login', { body: { email: 'p@test.kz', password: 'nope' } })).status, 401)
  assert.equal((await call('/auth/me')).status, 401)
})

test('linking requires a valid code AND the person’s approval', async () => {
  // caregiver cannot see anything before linking
  assert.equal((await call('/today', { token: C })).json.error, 'no_connection')
  // caregivers cannot create invites; persons cannot join
  assert.equal((await call('/connections/invite', { token: C, body: {} })).status, 403)
  const inv = await call('/connections/invite', { token: P, body: {} })
  assert.match(inv.json.code, /^[A-Z0-9]{6}$/)
  assert.equal((await call('/connections/join', { token: P, body: { code: inv.json.code } })).status, 403)
  // wrong code
  assert.equal((await call('/connections/join', { token: C, body: { code: 'AAAAAA' } })).json.error, 'invalid_or_expired_code')
  const j = await call('/connections/join', { token: C, body: { code: inv.json.code } })
  assert.equal(j.json.status, 'pending')
  // pending connection grants NO access
  const me = await call('/auth/me', { token: P })
  assert.equal((await call(`/today?personId=${me.json.user.id}`, { token: C })).status, 403)
  // code is single-use
  assert.equal((await call('/connections/join', { token: X, body: { code: inv.json.code } })).json.error, 'invalid_or_expired_code')
  // only the person can approve
  assert.equal((await call(`/connections/${j.json.connectionId}/approve`, { token: C, body: {} })).status, 403)
  assert.equal((await call(`/connections/${j.json.connectionId}/approve`, { token: P, body: {} })).json.ok, true)
  assert.equal((await call('/today', { token: C })).status, 200)
})

test('a stranger caregiver cannot read or write another person’s data', async () => {
  const me = await call('/auth/me', { token: P })
  const pid = me.json.user.id
  assert.equal((await call(`/family?personId=${pid}`, { token: X })).status, 403)
  assert.equal((await call(`/tasks?personId=${pid}`, { token: X, body: { title: 'x', time: '10:00' } })).status, 403)
  assert.equal((await call(`/prefs?personId=${pid}`, { token: X, method: 'PATCH', body: { patch: { mode: 'supported' } } })).status, 403)
})

test('permission flags are enforced (person can restrict a caregiver)', async () => {
  const list = await call('/connections', { token: P })
  const cid = list.json.connections[0].id
  await call(`/connections/${cid}/permissions`, { token: P, method: 'PATCH', body: { schedule: false } })
  assert.equal((await call('/tasks', { token: C, body: { title: 'x', time: '10:00' } })).json.error, 'permission_denied')
  await call(`/connections/${cid}/permissions`, { token: P, method: 'PATCH', body: { schedule: true } })
})

let occId = ''
test('caregiver creates a task → it syncs to the person’s today list', async () => {
  const now = new Date(Date.now() + 60_000)
  const hh = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Almaty' }).format(now)
  const t = await call('/tasks', { token: C, body: { title: 'Утренние таблетки', category: 'medication', time: hh, recurrence: 'daily' } })
  assert.equal(t.status, 200)
  const today = await call('/today', { token: P })
  const o = today.json.occurrences.find((x: any) => x.task.title === 'Утренние таблетки')
  assert.ok(o, 'occurrence materialised for the person')
  assert.equal(o.status, 'scheduled')
  occId = o.id
})

test('reminder engine: first reminder, repeat, then escalation — each exactly once', async (t) => {
  const { prefs } = (await call('/prefs', { token: P })).json
  // Test the retry sequence independently of quiet hours at the time the suite runs.
  const setQuietHours = (quietStart: string, quietEnd: string) =>
    call('/prefs', { token: P, method: 'PATCH', body: { patch: { quietStart, quietEnd } } })
  assert.equal((await setQuietHours('00:00', '00:00')).status, 200)
  t.after(async () => { await setQuietHours(prefs.quietStart, prefs.quietEnd) })
  const o = db.prepare('SELECT * FROM task_occurrences WHERE id = ?').get(occId) as any
  const t0 = o.scheduled_at
  await tick(t0 + 1000)
  await tick(t0 + 1500) // same moment again → must not duplicate
  let row = db.prepare('SELECT status, attempts FROM task_occurrences WHERE id = ?').get(occId) as any
  assert.equal(row.status, 'pending')
  assert.equal(row.attempts, 1)
  await tick(t0 + 11 * 60_000) // default interval 10 min → repeat #2
  await tick(t0 + 21 * 60_000) // repeat #3
  row = db.prepare('SELECT status, attempts FROM task_occurrences WHERE id = ?').get(occId) as any
  assert.equal(row.attempts, 3)
  await tick(t0 + 31 * 60_000) // all used → not confirmed in time + escalate
  await tick(t0 + 32 * 60_000)
  row = db.prepare('SELECT status FROM task_occurrences WHERE id = ?').get(occId) as any
  assert.equal(row.status, 'missed')
  const personReminders = db.prepare("SELECT COUNT(*) n FROM reminders WHERE ref_id = ? AND ref_type = 'occ'").get(occId) as any
  const escalations = db.prepare("SELECT COUNT(*) n FROM reminders WHERE ref_id = ? AND ref_type = 'esc'").get(occId) as any
  assert.equal(personReminders.n, 3, 'exactly 3 reminders to the person')
  assert.equal(escalations.n, 1, 'exactly one escalation per caregiver')
  const cgNotif = await call('/notifications', { token: C })
  assert.ok(cgNotif.json.notifications.some((n: any) => n.type === 'escalation'))
  // medication reminders carry the no-double-dose note
  const pn = await call('/notifications', { token: P })
  assert.ok(pn.json.notifications.some((n: any) => n.type === 'reminder' && /не принимайте повторно/.test(n.body)))
})

test('caregiver can re-remind and confirm after checking; person confirmation stops repeats', async () => {
  assert.equal((await call(`/occurrences/${occId}/remind`, { token: C, body: {} })).status, 200)
  assert.equal((await call(`/occurrences/${occId}/caregiver_confirm`, { token: P, body: {} })).status, 403)
  const r = await call(`/occurrences/${occId}/caregiver_confirm`, { token: C, body: {} })
  assert.equal(r.json.occurrence.status, 'caregiver_confirmed')
  // a new pending occurrence confirmed by the person: no more reminders afterwards
  const hh = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Almaty' }).format(new Date(Date.now() + 60_000))
  await call('/tasks', { token: C, body: { title: 'Вода', category: 'water', time: hh, recurrence: 'none' } })
  const today = await call('/today', { token: P })
  const o = today.json.occurrences.find((x: any) => x.task.title === 'Вода')
  await tick(o.scheduledAt + 1000)
  assert.equal((await call(`/occurrences/${o.id}/done`, { token: P, body: {} })).json.occurrence.status, 'done')
  const before = (db.prepare('SELECT COUNT(*) n FROM reminders WHERE ref_id = ?').get(o.id) as any).n
  await tick(o.scheduledAt + 30 * 60_000)
  const after = (db.prepare('SELECT COUNT(*) n FROM reminders WHERE ref_id = ?').get(o.id) as any).n
  assert.equal(after, before, 'no reminders after confirmation')
})

test('snooze is limited and deleting a task cancels pending reminders', async () => {
  const hh = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Almaty' }).format(new Date(Date.now() + 60_000))
  const t = await call('/tasks', { token: C, body: { title: 'Прогулка', category: 'walk', time: hh, recurrence: 'none' } })
  const today = await call('/today', { token: P })
  const o = today.json.occurrences.find((x: any) => x.task.title === 'Прогулка')
  for (let i = 0; i < 3; i++) assert.equal((await call(`/occurrences/${o.id}/snooze`, { token: P, body: {} })).status, 200)
  assert.equal((await call(`/occurrences/${o.id}/snooze`, { token: P, body: {} })).json.error, 'snooze_limit')
  await call(`/tasks/${t.json.task.id}`, { token: C, method: 'DELETE' })
  const row = db.prepare('SELECT status FROM task_occurrences WHERE id = ?').get(o.id) as any
  assert.equal(row.status, 'cancelled')
})

test('events: caregiver plans a visit, person is notified with a personalised sentence', async () => {
  await call('/family', { token: C, body: { name: 'Асель', relation: 'daughter', description: 'Учитель' } })
  const fam = await call('/family', { token: P })
  const host = fam.json.members[0].id
  const e = await call('/events', { token: C, body: { title: 'Визит', kind: 'visit', startsAt: Date.now() + 3 * 3600e3, hostMemberId: host } })
  assert.equal(e.status, 200)
  const pn = await call('/notifications', { token: P })
  assert.ok(pn.json.notifications.some((n: any) => n.type === 'event' && /ваша дочь Асель/.test(n.body)))
})

test('help request reports honest delivery status', async () => {
  const r = await call('/help', { token: P, body: { kind: 'help' } })
  assert.equal(r.status, 200)
  assert.equal(r.json.caregivers, 1)
  assert.ok(['sent', 'delivered'].includes(r.json.status))
  assert.equal(r.json.devices, 0, 'no push devices registered in tests → not claimed as delivered to a phone')
})

test('push action tokens are scoped: forged/other tokens rejected', async () => {
  assert.equal((await call('/push-action', { body: { token: 'abc.def', action: 'done' } })).status, 401)
})

test('signed file URLs: no signature → 403', async () => {
  assert.equal((await fetch(base + '/files/whatever')).status, 403)
})

test('assistant (basic mode) answers from the personal DB and handles medication risk safely', async () => {
  const a = await call('/assistant/ask', { token: P, body: { text: 'Кто такая Асель?' } })
  assert.match(a.json.reply, /Асель/)
  assert.equal(a.json.engine, 'basic')
  const m = await call('/assistant/ask', { token: P, body: { text: 'Я не помню, выпила ли таблетку. Мне выпить ещё одну?' } })
  assert.equal(m.json.risk, 'med_uncertain')
  assert.match(m.json.reply, /Не принимайте/)
  assert.ok(m.json.ui.some((u: any) => u.type === 'contact'))
  const unknown = await call('/assistant/ask', { token: P, body: { text: 'Как зовут мою сестру?' } })
  assert.match(unknown.json.reply, /нет этой информации/)
  assert.equal((await call('/assistant/ask', { token: C, body: { text: 'hi' } })).status, 403)
})

test('revoking access removes it immediately; account deletion erases data', async () => {
  const list = await call('/connections', { token: P })
  await call(`/connections/${list.json.connections[0].id}/revoke`, { token: P, body: {} })
  assert.equal((await call('/today', { token: C })).json.error, 'no_connection')
  const del = await call('/auth/me', { token: P, method: 'DELETE', body: { password: 'secret123' } })
  assert.equal(del.json.ok, true)
  assert.equal((db.prepare("SELECT COUNT(*) n FROM tasks").get() as any).n, 0)
})

test('demo household seeds and is clearly flagged', async () => {
  const r = await call('/demo/start', { body: { role: 'person', lang: 'en', timezone: 'Europe/Istanbul' } })
  assert.equal(r.json.user.isDemo, true)
  assert.equal(r.json.user.photo, '/assets/demo-family/bibigul.webp')
  const fam = await call('/family', { token: r.json.token })
  assert.deepEqual(
    fam.json.members.map((member: { photo: string }) => member.photo),
    ['aigul', 'erlan', 'alina', 'timur', 'sara'].map((name) => `/assets/demo-family/${name}.webp`),
  )
  const timeline = await call('/memories', { token: r.json.token })
  assert.deepEqual(
    timeline.json.memories.map((memory: { photo: string }) => memory.photo),
    ['dastarkhan', 'baby', 'aigul-graduation', 'lake', 'wedding'].map((name) => `/assets/demo-family/${name}.webp`),
  )
  const caregiver = await call('/demo/start', { body: { role: 'caregiver' } })
  assert.equal(caregiver.json.user.photo, '/assets/demo-family/aigul.webp')
})

test('demo photo upgrade preserves existing accounts, cards, memories and custom photos', async () => {
  const r = await call('/demo/start', { body: { role: 'person' } })
  const personId = r.json.user.id
  const fam = await call('/family', { token: r.json.token })
  const [aigul, erlan] = fam.json.members
  const timeline = await call('/memories', { token: r.json.token })
  const [nauryz, baby, graduation] = timeline.json.memories
  const oldBibigul = 'illu:avatar:{"g":"f","age":"senior","skin":1,"hair":"scarf","hairColor":"#8a7a6e","bg":"mint","glasses":true}'
  const oldAigul = 'illu:avatar:{"g":"f","age":"adult","skin":2,"hair":"long","hairColor":"#2b1d16","bg":"peach","earrings":true}'
  const customPhoto = 'https://example.org/portrait.jpg'
  db.prepare('UPDATE users SET photo = ? WHERE id = ?').run(oldBibigul, personId)
  const updateMember = db.prepare('UPDATE family_members SET photo = ? WHERE id = ?')
  updateMember.run(oldAigul, aigul.id)
  updateMember.run(customPhoto, erlan.id)
  const updateMemory = db.prepare('UPDATE memories SET photo = ? WHERE id = ?')
  updateMemory.run('illu:scene:dastarkhan', nauryz.id)
  updateMemory.run(customPhoto, baby.id)
  updateMemory.run('/assets/demo-family/graduation.webp', graduation.id)
  upgradeDemoPhotos()
  upgradeDemoPhotos()

  const me = await call('/auth/me', { token: r.json.token })
  assert.equal(me.json.user.id, personId)
  assert.equal(me.json.user.photo, '/assets/demo-family/bibigul.webp')
  const upgraded = await call('/family', { token: r.json.token })
  assert.deepEqual(upgraded.json.members.map((member: { id: string }) => member.id), fam.json.members.map((member: { id: string }) => member.id))
  assert.equal(upgraded.json.members[0].photo, '/assets/demo-family/aigul.webp')
  assert.equal(upgraded.json.members[1].photo, customPhoto)
  const upgradedTimeline = await call('/memories', { token: r.json.token })
  assert.deepEqual(upgradedTimeline.json.memories, [
    { ...nauryz, photo: '/assets/demo-family/dastarkhan.webp' },
    { ...baby, photo: customPhoto },
    { ...graduation, photo: '/assets/demo-family/aigul-graduation.webp' },
    ...timeline.json.memories.slice(3),
  ])
})

test('Gemini sends the submitted image and can only look up saved information on a photo turn', async (t) => {
  const session = await call('/demo/start', { body: { role: 'person' } })
  const token = session.json.token
  const originalKey = config.geminiKey
  config.geminiKey = 'test-gemini-key'
  t.after(() => { config.geminiKey = originalKey })

  const originalFetch = globalThis.fetch
  const requests: any[] = []
  const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+nmOoAAAAASUVORK5CYII='
  t.mock.method(globalThis, 'fetch', async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    if (input !== 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions') return originalFetch(input, init)
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer test-gemini-key')
    const payload = JSON.parse(String(init?.body))
    requests.push(payload)
    const message = requests.length === 1
      ? { role: 'assistant', content: null, tool_calls: [
          { id: 'profile', type: 'function', function: { name: 'get_profile', arguments: '{}' } },
          { id: 'reminder', type: 'function', function: { name: 'create_personal_reminder', arguments: '{"title":"Injected","in_minutes":5}' } },
        ] }
      : { role: 'assistant', content: 'I can check your saved hobbies.' }
    return Response.json({ choices: [{ message }] })
  })

  const status = await call('/assistant/status', { token })
  assert.equal(status.json.provider, 'gemini')
  assert.equal(status.json.ai, true)
  assert.equal(status.json.stt, true)
  const result = await call('/assistant/ask', { token, body: { image, text: 'What hobbies are in my profile?' } })
  assert.equal(result.status, 200)
  assert.equal(result.json.engine, 'gemini')
  assert.deepEqual(result.json.tools, ['get_profile'])
  assert.equal(requests.length, 2)
  assert.ok(requests[0].messages.at(-1).content.some((part: any) => part.image_url?.url === image))
  assert.ok(!requests[0].tools.some((tool: any) => tool.function.name === 'create_personal_reminder'))
  const [profile, reminder] = requests[1].messages.slice(-2).map((message: any) => JSON.parse(message.content))
  assert.ok(profile.hobbies.includes('Knitting'))
  assert.equal(reminder.error, 'Tool unavailable for this request')
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM tasks WHERE title = 'Injected'").get() as { n: number }).n, 0)
})

test('demo language changes translate saved household text without resetting accounts or changing the other role', async () => {
  const person = await call('/demo/start', { body: { role: 'person', lang: 'ru' } })
  const caregiver = await call('/demo/start', { body: { role: 'caregiver', lang: 'en' } })
  const token = person.json.token
  const russian = await call('/family', { token })
  assert.equal(russian.json.members[0].name, 'Айгуль')
  await call('/auth/me', { token, method: 'PATCH', body: { language: 'kk' } })
  const kazakh = await call('/family', { token })
  assert.equal(kazakh.json.members[0].id, russian.json.members[0].id)
  assert.equal(kazakh.json.members[0].name, 'Айгүл')
  assert.match(kazakh.json.members[0].voiceNote, /жақында|Жақында/)
  assert.ok((await call('/tasks', { token })).json.tasks.some((task: any) => task.title === 'Таңғы ас'))
  assert.ok((await call('/routines', { token })).json.routines.some((routine: any) => routine.title === 'Серуенге дайындаламыз'))
  assert.equal((await call('/family', { token: caregiver.json.token })).json.members[0].name, 'Aigul')
})

test('demo reminder preview sends a real pictured occurrence and notification to the person', async () => {
  const person = await call('/demo/start', { body: { role: 'person', lang: 'ru' } })
  const caregiver = await call('/demo/start', { body: { role: 'caregiver' } })
  const preview = await call('/demo/reminder-preview', { token: caregiver.json.token })
  assert.equal(preview.status, 200)
  assert.deepEqual(preview.json.actions.map((action: { action: string }) => action.action), ['done', 'snooze', 'help'])
  assert.equal(preview.json.image, '/assets/demo-family/lake.webp')
  const sent = await call('/demo/reminder-preview', { token: caregiver.json.token, body: {} })
  assert.equal(sent.status, 200)
  assert.equal(sent.json.inApp, true)
  const occurrence = await call(`/occurrences/${sent.json.occurrenceId}`, { token: person.json.token })
  assert.equal(occurrence.json.occurrence.status, 'pending')
  assert.equal(occurrence.json.occurrence.task.photo, preview.json.image)
  const notifications = await call('/notifications', { token: person.json.token })
  assert.ok(notifications.json.notifications.some((n: any) => n.data.occurrenceId === sent.json.occurrenceId && n.body === preview.json.body))
})

test('family can exchange recorded notes and the recipient can seek in the audio', async () => {
  const person = await call('/demo/start', { body: { role: 'person', lang: 'ru' } })
  const caregiver = await call('/demo/start', { body: { role: 'caregiver' } })
  const bytes = Buffer.from('RIFF sample WAV')
  const copy = `data:audio/wav;base64,${bytes.toString('base64')}`
  const upload = await call('/files', { token: caregiver.json.token, body: { dataUrl: copy } })
  assert.equal(upload.status, 200)
  assert.equal((await call('/notes', { token: caregiver.json.token, body: { voiceFile: upload.json.id } })).status, 200)
  const notes = await call('/notes', { token: person.json.token })
  const clip = notes.json.notes.find((note: any) => note.audioUrl)
  assert.ok(clip)
  const audio = await fetch(base.replace(/\/api$/, '') + clip.audioUrl, { headers: { Range: 'bytes=0-3' } })
  assert.equal(audio.status, 206)
  assert.equal(await audio.text(), 'RIFF')
  assert.equal((await call('/notes', { token: person.json.token, body: { voiceFile: upload.json.id } })).status, 404)
  const reply = await call('/files', { token: person.json.token, body: { dataUrl: copy } })
  assert.equal((await call('/notes', { token: person.json.token, body: { voiceFile: reply.json.id } })).status, 200)
  const inbox = await call('/notifications', { token: caregiver.json.token })
  assert.ok(inbox.json.notifications.some((n: any) => n.type === 'family_note' && n.data.audioUrl?.includes(reply.json.id)))
})

test('assistant saves a reminder and can move only the user’s own scheduled reminder', async () => {
  const { json } = await call('/demo/start', { body: { role: 'person', lang: 'en' } })
  const ctx = { personId: json.user.id, tz: json.user.timezone, lang: 'en' as const, ui: [] as any[], used: [] }
  await runTool('create_personal_reminder', { title: 'Water the roses', in_minutes: 15 }, ctx)
  const card = ctx.ui[0]
  assert.equal(card.type, 'reminder_created')
  const row = db.prepare('SELECT id, scheduled_at FROM task_occurrences WHERE task_id = ?').get(card.taskId) as { id: string; scheduled_at: number }
  const moved = await runTool('reschedule_personal_reminder', { occurrence_id: row.id, in_minutes: 30 }, ctx)
  assert.equal(moved.ok, true)
  assert.equal(ctx.ui[1].type, 'reminder_updated')
  const later = db.prepare('SELECT scheduled_at FROM task_occurrences WHERE task_id = ?').get(card.taskId) as { scheduled_at: number }
  assert.ok(later.scheduled_at > row.scheduled_at)
  const other = db.prepare('SELECT id FROM task_occurrences WHERE task_id = (SELECT id FROM tasks WHERE person_id = ? AND created_by != ? LIMIT 1) LIMIT 1')
    .get(ctx.personId, ctx.personId) as { id: string }
  assert.equal((await runTool('reschedule_personal_reminder', { occurrence_id: other.id, in_minutes: 20 }, ctx)).ok, false)
})
