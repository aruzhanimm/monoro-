import { Router } from 'express'
import { all, one, now, j, logActivity } from '../db.ts'
import { HttpError, signedFileUrl } from '../auth.ts'
import { resolvePerson } from '../access.ts'
import { notify } from '../push.ts'
import { asLang, st } from '../i18n.ts'

/** Family notes: a short message (+ optional photo) from a relative shown big on the person's home screen. */
export const notesRouter = Router()

notesRouter.post('/', async (req, res) => {
  const u = req.user!
  if (u.role !== 'caregiver') throw new HttpError(403, 'forbidden')
  const personId = resolvePerson(req, 'family')
  const text = String(req.body?.text || '').trim().slice(0, 280)
  if (!text) throw new HttpError(400, 'empty')
  const p = one<any>('SELECT language, is_demo FROM users WHERE id = ?', personId)
  const lang = asLang(p.language)
  const sender = one<any>('SELECT photo FROM users WHERE id = ?', u.id)
  const member = one<any>('SELECT id, photo, relation FROM family_members WHERE person_id = ? AND (linked_user_id = ? OR name = ?) LIMIT 1', personId, u.id, u.name)
  const r = await notify({
    userId: personId,
    personId,
    type: 'family_note',
    title: (p.is_demo ? st(lang, 'demo_prefix') : '') + st(lang, 'message_title', { name: u.name }),
    body: text,
    url: '/p/home',
    data: { fromName: u.name, fromId: u.id, memberId: member?.id || null, photo: req.body?.photo || null, senderPhoto: member?.photo || sender?.photo || null },
  })
  logActivity(personId, u.id, 'family_note_sent', { text: text.slice(0, 60) })
  res.json({ ok: true, delivery: r })
})

notesRouter.get('/', (req, res) => {
  const personId = resolvePerson(req)
  const rows = all<any>("SELECT * FROM notifications WHERE user_id = ? AND type = 'family_note' AND created_at > ? ORDER BY created_at DESC LIMIT 5", personId, now() - 3 * 86400e3)
  res.json({
    notes: rows.map((r) => {
      const d = j<any>(r.data, {})
      return { id: r.id, text: r.body, fromName: d.fromName, memberId: d.memberId, photo: signedFileUrl(d.photo), senderPhoto: signedFileUrl(d.senderPhoto), readAt: r.read_at, createdAt: r.created_at }
    }),
  })
})
