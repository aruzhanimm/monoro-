import { Router } from 'express'
import { randomInt } from 'node:crypto'
import { one, all, run, id, now, j, logActivity } from '../db.ts'
import { HttpError, rateLimit, sha256, signedFileUrl } from '../auth.ts'
import { DEFAULT_PERMS } from '../access.ts'
import { notify } from '../push.ts'
import { broadcastChange, sendTo } from '../realtime.ts'
import { asLang, st } from '../i18n.ts'
import { config } from '../config.ts'

export const connectionsRouter = Router()
const ALPH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const INVITE_TTL = 30 * 60 * 1000

connectionsRouter.get('/', (req, res) => {
  const u = req.user!
  const rows =
    u.role === 'person'
      ? all<any>(
          `SELECT c.*, u.name, u.email, u.phone, u.photo, u.relation AS user_relation FROM caregiver_connections c JOIN users u ON u.id = c.caregiver_id
           WHERE c.person_id = ? AND c.status != 'revoked' ORDER BY c.created_at`,
          u.id,
        )
      : all<any>(
          `SELECT c.*, u.name, u.email, u.phone, u.photo, u.timezone, u.language, u.is_demo FROM caregiver_connections c JOIN users u ON u.id = c.person_id
           WHERE c.caregiver_id = ? AND c.status != 'revoked' ORDER BY c.created_at`,
          u.id,
        )
  res.json({
    connections: rows.map((r) => ({
      id: r.id,
      status: r.status,
      relation: r.relation || r.user_relation,
      permissions: { ...DEFAULT_PERMS, ...j(r.permissions, {}) },
      createdAt: r.created_at,
      approvedAt: r.approved_at,
      other: { id: u.role === 'person' ? r.caregiver_id : r.person_id, name: r.name, phone: r.phone, photo: signedFileUrl(r.photo), timezone: r.timezone, language: r.language, isDemo: !!r.is_demo },
    })),
  })
})

connectionsRouter.post('/invite', (req, res) => {
  const u = req.user!
  if (u.role !== 'person') throw new HttpError(403, 'only_person_can_invite')
  rateLimit(`invite:${u.id}`, 20, 60 * 60 * 1000)
  let code = ''
  for (let i = 0; i < 6; i++) code += ALPH[randomInt(ALPH.length)]
  const expiresAt = now() + INVITE_TTL
  // Old unused invites are invalidated: at most one live code per person.
  run('DELETE FROM invitations WHERE person_id = ? AND used_at IS NULL', u.id)
  run('INSERT INTO invitations (id, person_id, code_hash, expires_at, created_at) VALUES (?,?,?,?,?)', id(), u.id, sha256(code), expiresAt, now())
  res.json({ code, expiresAt, link: `${config.publicUrl}/join?code=${code}` })
})

connectionsRouter.post('/join', async (req, res) => {
  const u = req.user!
  if (u.role !== 'caregiver') throw new HttpError(403, 'only_caregiver_can_join')
  rateLimit(`join:${u.id}`, 8, 10 * 60 * 1000)
  const code = String(req.body?.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  const inv = one<any>('SELECT * FROM invitations WHERE code_hash = ?', sha256(code))
  if (!inv || inv.used_at || inv.expires_at < now()) throw new HttpError(404, 'invalid_or_expired_code')
  run('UPDATE invitations SET used_at = ?, used_by = ? WHERE id = ? AND used_at IS NULL', now(), u.id, inv.id)
  const relation = String(req.body?.relation || one<any>('SELECT relation FROM users WHERE id = ?', u.id)?.relation || '')
  const existing = one<any>('SELECT * FROM caregiver_connections WHERE person_id = ? AND caregiver_id = ?', inv.person_id, u.id)
  let cid = existing?.id
  if (existing) {
    if (existing.status === 'active') return res.json({ connectionId: existing.id, status: 'active' })
    run("UPDATE caregiver_connections SET status = 'pending', revoked_at = NULL, relation = ?, created_at = ? WHERE id = ?", relation, now(), existing.id)
  } else {
    cid = id()
    run(
      "INSERT INTO caregiver_connections (id, person_id, caregiver_id, relation, status, permissions, created_at) VALUES (?,?,?,?, 'pending', ?, ?)",
      cid, inv.person_id, u.id, relation, JSON.stringify(DEFAULT_PERMS), now(),
    )
  }
  // The person must explicitly approve on their own device — knowing a code alone grants nothing.
  const person = one<any>('SELECT language, is_demo FROM users WHERE id = ?', inv.person_id)
  const lang = asLang(person.language)
  await notify({
    userId: inv.person_id,
    personId: inv.person_id,
    type: 'connect_request',
    title: st(lang, 'connect_title', { name: u.name }),
    body: st(lang, 'connect_body'),
    url: '/p/profile?connect=1',
    data: { connectionId: cid },
  })
  sendTo(inv.person_id, 'change', { personId: inv.person_id, topics: ['connections'] })
  res.json({ connectionId: cid, status: 'pending' })
})

function ownConnection(connId: string, userId: string) {
  const c = one<any>('SELECT * FROM caregiver_connections WHERE id = ?', connId)
  if (!c || (c.person_id !== userId && c.caregiver_id !== userId)) throw new HttpError(404, 'not_found')
  return c
}

connectionsRouter.post('/:id/approve', async (req, res) => {
  const u = req.user!
  const c = ownConnection(req.params.id, u.id)
  if (c.person_id !== u.id) throw new HttpError(403, 'only_person_can_approve')
  if (c.status !== 'pending') throw new HttpError(409, 'not_pending')
  run("UPDATE caregiver_connections SET status = 'active', approved_at = ? WHERE id = ?", now(), c.id)
  logActivity(u.id, u.id, 'caregiver_connected', { caregiverId: c.caregiver_id })
  const cg = one<any>('SELECT language FROM users WHERE id = ?', c.caregiver_id)
  await notify({ userId: c.caregiver_id, personId: u.id, type: 'connect_ok', title: st(asLang(cg.language), 'connect_ok'), body: u.name, url: '/c/overview' })
  broadcastChange(u.id, ['connections'])
  res.json({ ok: true })
})

connectionsRouter.post('/:id/revoke', (req, res) => {
  const u = req.user!
  const c = ownConnection(req.params.id, u.id)
  run("UPDATE caregiver_connections SET status = 'revoked', revoked_at = ? WHERE id = ?", now(), c.id)
  logActivity(c.person_id, u.id, 'caregiver_disconnected', { caregiverId: c.caregiver_id })
  sendTo(c.person_id, 'change', { personId: c.person_id, topics: ['connections'] })
  sendTo(c.caregiver_id, 'change', { personId: c.person_id, topics: ['connections'] })
  res.json({ ok: true })
})

connectionsRouter.patch('/:id/permissions', (req, res) => {
  const u = req.user!
  const c = ownConnection(req.params.id, u.id)
  if (c.person_id !== u.id) throw new HttpError(403, 'only_person_can_change_permissions')
  const next: Record<string, boolean> = { ...DEFAULT_PERMS, ...j(c.permissions, {}) }
  for (const k of Object.keys(DEFAULT_PERMS)) if (typeof req.body?.[k] === 'boolean') next[k] = req.body[k]
  run('UPDATE caregiver_connections SET permissions = ? WHERE id = ?', JSON.stringify(next), c.id)
  broadcastChange(u.id, ['connections'])
  res.json({ permissions: next })
})
