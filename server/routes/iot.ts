import { Router } from 'express'
import { randomBytes } from 'node:crypto'
import { one, all, run, id, now, j, logActivity } from '../db.ts'
import { HttpError, sha256, rateLimit } from '../auth.ts'
import { resolvePerson, caregiversWithPerm } from '../access.ts'
import { notify } from '../push.ts'
import { broadcastChange } from '../realtime.ts'
import { asLang, st, type Lang } from '../i18n.ts'
import { getPrefs } from '../prefs.ts'
import { isInQuietHours, localDate, zonedToUtc } from '../time.ts'

/**
 * Smart-home layer — vendor-neutral. Every device speaks to Memoro through one normalized event shape:
 *   { type, severity?, payload? }  →  POST /api/iot/ingest  (Bearer <device token>)
 * Adapters (Home Assistant automation webhook, MQTT bridge, wearable cloud webhooks) only translate into it.
 */
export const iotRouter = Router()
export const iotPublicRouter = Router()

export const DEVICE_KINDS = ['motion', 'door', 'smart_plug', 'watch', 'help_button', 'speaker', 'camera', 'smoke', 'bed', 'water_leak'] as const
export const EVENT_TYPES: Record<string, { severity: 'info' | 'attention'; kinds: string[] }> = {
  motion_detected: { severity: 'info', kinds: ['motion', 'camera'] },
  door_opened: { severity: 'info', kinds: ['door'] },
  help_pressed: { severity: 'attention', kinds: ['help_button', 'watch'] },
  possible_fall: { severity: 'attention', kinds: ['watch', 'motion'] },
  smoke_alarm: { severity: 'attention', kinds: ['smoke'] },
  plug_on: { severity: 'info', kinds: ['smart_plug'] },
  plug_left_on: { severity: 'attention', kinds: ['smart_plug'] },
  watch_steps: { severity: 'info', kinds: ['watch'] },
  out_of_bed: { severity: 'info', kinds: ['bed'] },
  water_leak: { severity: 'attention', kinds: ['water_leak'] },
  voice_request: { severity: 'info', kinds: ['speaker'] },
  unusual_inactivity: { severity: 'attention', kinds: ['motion'] },
}

export const INTEGRATIONS = [
  { id: 'home_assistant', status: 'planned', protocol: 'REST webhook / WebSocket API', kinds: ['motion', 'door', 'smart_plug', 'smoke', 'water_leak', 'bed'] },
  { id: 'mqtt', status: 'planned', protocol: 'MQTT bridge → webhook', kinds: ['motion', 'door', 'smart_plug', 'help_button'] },
  { id: 'matter', status: 'research', protocol: 'Matter via Home Assistant', kinds: ['door', 'smart_plug', 'motion'] },
  { id: 'wearables', status: 'planned', protocol: 'Vendor cloud webhooks (watch / fall-detection)', kinds: ['watch'] },
  { id: 'speakers', status: 'research', protocol: 'Smart speaker skill → Memoro assistant API', kinds: ['speaker'] },
  { id: 'webhook', status: 'available', protocol: 'Generic HTTPS webhook (works today)', kinds: [...DEVICE_KINDS] },
]

function deviceOut(d: any) {
  return { id: d.id, kind: d.kind, name: d.name, room: d.room, integration: d.integration, status: d.status, notify: !!d.notify, shareWithFamily: !!d.share_with_family, simulated: !!d.simulated, lastEventAt: d.last_event_at, createdAt: d.created_at }
}

const TXT: Record<string, Record<Lang, string>> = {
  help_pressed: { ru: 'Нажата кнопка помощи. Пожалуйста, свяжитесь.', en: 'Help button pressed. Please get in touch.', kk: 'Көмек түймесі басылды. Хабарласыңыз.' },
  possible_fall: { ru: 'Устройство сообщило о возможном падении. Это неподтверждённый сигнал — пожалуйста, проверьте лично или позвоните.', en: 'The device reported a possible fall. This is an unverified signal — please check in person or call.', kk: 'Құрылғы ықтимал құлау туралы хабарлады. Бұл расталмаған сигнал — хабарласып тексеріңіз.' },
  smoke_alarm: { ru: 'Сработал датчик дыма. Проверьте ситуацию немедленно.', en: 'Smoke sensor triggered. Check right away.', kk: 'Түтін датчигі іске қосылды. Дереу тексеріңіз.' },
  plug_left_on: { ru: 'Розетка долго остаётся включённой.', en: 'A smart plug has been on for a long time.', kk: 'Розетка ұзақ уақыт қосулы тұр.' },
  water_leak: { ru: 'Датчик сообщает о протечке воды.', en: 'Water leak sensor triggered.', kk: 'Су ағуы датчигі іске қосылды.' },
  unusual_inactivity: { ru: 'Давно нет активности, а утреннее дело не подтверждено. Это не означает проблему — возможно, стоит позвонить.', en: 'No activity for a while and the morning activity is unconfirmed. This does not mean something is wrong — a quick call may help.', kk: 'Біраз уақыт белсенділік жоқ, таңғы іс расталмаған. Бұл мәселе дегенді білдірмейді — қоңырау шалып көріңіз.' },
  door_night: { ru: 'Дверь открылась ночью.', en: 'The door opened during the night.', kk: 'Есік түнде ашылды.' },
}

/** Rules: combine device signal + schedule + preferences. Never infer medical events from absence of data. */
async function processEvent(personId: string, device: any | null, type: string, payload: any, simulated: boolean) {
  const meta = EVENT_TYPES[type]
  if (!meta) throw new HttpError(400, 'unknown_event_type')
  const person = one<any>('SELECT id, name, timezone, is_demo FROM users WHERE id = ?', personId)
  let severity = meta.severity
  let ruleKey: string | null = meta.severity === 'attention' ? type : null
  if (type === 'door_opened') {
    const prefs = getPrefs(personId)
    if (isInQuietHours(now(), person.timezone, prefs.quietStart, prefs.quietEnd)) {
      severity = 'attention'
      ruleKey = 'door_night'
    }
  }
  if (type === 'unusual_inactivity') {
    // only escalate if a morning activity is also unconfirmed
    const date = localDate(now(), person.timezone)
    const noon = zonedToUtc(date, '12:00', person.timezone)
    const unconf = one<any>("SELECT COUNT(*) n FROM task_occurrences WHERE person_id = ? AND local_date = ? AND scheduled_at < ? AND status IN ('pending','missed','snoozed')", personId, date, noon).n
    if (!unconf) {
      severity = 'info'
      ruleKey = null
    }
  }
  const eid = id()
  run(
    'INSERT INTO device_events (id, device_id, person_id, type, severity, payload, simulated, created_at) VALUES (?,?,?,?,?,?,?,?)',
    eid, device?.id || null, personId, type, severity, JSON.stringify(payload || {}), simulated ? 1 : 0, now(),
  )
  if (device) run('UPDATE devices SET last_event_at = ? WHERE id = ?', now(), device.id)
  logActivity(personId, null, 'device_event', { type, device: device?.name, simulated, severity })
  if (ruleKey && (!device || device.notify)) {
    for (const cg of caregiversWithPerm(personId, 'smarthome')) {
      const lang = asLang(one<any>('SELECT language FROM users WHERE id = ?', cg)?.language)
      const prefix = simulated ? (lang === 'en' ? '[SIMULATED] ' : lang === 'kk' ? '[СИМУЛЯЦИЯ] ' : '[СИМУЛЯЦИЯ] ') : ''
      await notify({
        userId: cg,
        personId,
        type: 'device_alert',
        title: prefix + st(lang, 'device_title', { device: device?.name || type }),
        body: TXT[ruleKey][lang],
        url: '/c/home',
        data: { deviceEventId: eid, simulated },
        push: { requireInteraction: type === 'smoke_alarm' || type === 'help_pressed' },
      })
    }
  }
  broadcastChange(personId, ['smarthome', 'activity'])
  return { id: eid, severity, alerted: !!ruleKey }
}

iotRouter.get('/', (req, res) => {
  const personId = resolvePerson(req, 'smarthome')
  const devices = all<any>('SELECT * FROM devices WHERE person_id = ? ORDER BY created_at', personId).map(deviceOut)
  const events = all<any>(
    'SELECT e.*, d.name AS device_name, d.kind FROM device_events e LEFT JOIN devices d ON d.id = e.device_id WHERE e.person_id = ? ORDER BY e.created_at DESC LIMIT 60',
    personId,
  ).map((e) => ({ id: e.id, type: e.type, severity: e.severity, simulated: !!e.simulated, deviceName: e.device_name, kind: e.kind, payload: j(e.payload, {}), reviewedBy: e.reviewed_by, createdAt: e.created_at }))
  res.json({ devices, events, integrations: INTEGRATIONS, eventTypes: EVENT_TYPES })
})

iotRouter.post('/devices', (req, res) => {
  const personId = resolvePerson(req, 'smarthome')
  const b = req.body || {}
  if (!DEVICE_KINDS.includes(b.kind)) throw new HttpError(400, 'bad_kind')
  const did = id()
  const token = randomBytes(24).toString('base64url')
  const simulated = !!b.simulated
  run(
    'INSERT INTO devices (id, person_id, kind, name, room, integration, status, ingest_token_hash, notify, simulated, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    did, personId, b.kind, String(b.name || b.kind).slice(0, 60), b.room ? String(b.room).slice(0, 40) : null, simulated ? 'demo' : 'webhook',
    simulated ? 'simulated' : 'not_connected', sha256(token), 1, simulated ? 1 : 0, now(),
  )
  logActivity(personId, req.user!.id, 'device_added', { name: b.name, kind: b.kind, simulated })
  broadcastChange(personId, ['smarthome'])
  // The ingest token is shown ONCE (only its hash is stored).
  res.json({ device: deviceOut(one('SELECT * FROM devices WHERE id = ?', did)), ingestToken: simulated ? null : token, ingestUrl: '/api/iot/ingest' })
})
iotRouter.patch('/devices/:id', (req, res) => {
  const personId = resolvePerson(req, 'smarthome')
  const d = one<any>('SELECT * FROM devices WHERE id = ? AND person_id = ?', req.params.id, personId)
  if (!d) throw new HttpError(404, 'not_found')
  if (typeof req.body?.notify === 'boolean') run('UPDATE devices SET notify = ? WHERE id = ?', req.body.notify ? 1 : 0, d.id)
  if (typeof req.body?.shareWithFamily === 'boolean') run('UPDATE devices SET share_with_family = ? WHERE id = ?', req.body.shareWithFamily ? 1 : 0, d.id)
  if (req.body?.name) run('UPDATE devices SET name = ? WHERE id = ?', String(req.body.name).slice(0, 60), d.id)
  broadcastChange(personId, ['smarthome'])
  res.json({ device: deviceOut(one('SELECT * FROM devices WHERE id = ?', d.id)) })
})
iotRouter.delete('/devices/:id', (req, res) => {
  const personId = resolvePerson(req, 'smarthome')
  run('DELETE FROM devices WHERE id = ? AND person_id = ?', req.params.id, personId)
  broadcastChange(personId, ['smarthome'])
  res.json({ ok: true })
})
iotRouter.post('/events/:id/review', (req, res) => {
  const personId = resolvePerson(req, 'smarthome')
  run('UPDATE device_events SET reviewed_by = ? WHERE id = ? AND person_id = ?', req.user!.id, req.params.id, personId)
  broadcastChange(personId, ['smarthome'])
  res.json({ ok: true })
})

/** Demo-only simulator. Events are stored with simulated=1 and labelled everywhere. */
iotRouter.post('/simulate', async (req, res) => {
  const personId = resolvePerson(req, 'smarthome')
  rateLimit(`sim:${req.user!.id}`, 30, 60 * 1000)
  const type = String(req.body?.type || '')
  const device = req.body?.deviceId ? one<any>('SELECT * FROM devices WHERE id = ? AND person_id = ? AND simulated = 1', req.body.deviceId, personId) : null
  if (req.body?.deviceId && !device) throw new HttpError(400, 'only_simulated_devices')
  res.json(await processEvent(personId, device, type, { source: 'simulator' }, true))
})

/** Real ingestion endpoint for adapters (Home Assistant automation, MQTT bridge, wearable webhook). */
iotPublicRouter.post('/ingest', async (req, res) => {
  const h = String(req.headers.authorization || '')
  const token = h.startsWith('Bearer ') ? h.slice(7) : ''
  if (!token) throw new HttpError(401, 'missing_token')
  rateLimit(`ingest:${sha256(token).slice(0, 16)}`, 120, 60 * 1000)
  const d = one<any>('SELECT * FROM devices WHERE ingest_token_hash = ? AND simulated = 0', sha256(token))
  if (!d) throw new HttpError(401, 'bad_token')
  if (d.status !== 'connected') run("UPDATE devices SET status = 'connected' WHERE id = ?", d.id)
  res.json(await processEvent(d.person_id, d, String(req.body?.type || ''), req.body?.payload || {}, false))
})
