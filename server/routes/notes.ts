import { Router } from 'express'
import { all, one, now, j, logActivity } from '../db.ts'
import { HttpError, rateLimit, signedFileUrl } from '../auth.ts'
import { caregiversWithPerm, resolvePerson } from '../access.ts'
import { notify } from '../push.ts'
import { asLang, st, type Lang } from '../i18n.ts'
import { demoText, localizeDemoData } from '../seed/demo.ts'

export const notesRouter = Router()

const VOICE_NOTE: Record<Lang, string> = { kk: 'Дауыстық хабарлама', ru: 'Голосовое сообщение', en: 'Voice message' }

notesRouter.post('/', async (req, res) => {
  const u = req.user!
  rateLimit(`notes:${u.id}`, 20, 10 * 60_000)
  const personId = resolvePerson(req, 'family')
  const text = String(req.body?.text || '').trim().slice(0, 280)
  const voiceFile = typeof req.body?.voiceFile === 'string' ? req.body.voiceFile : null
  if (!text && !voiceFile) throw new HttpError(400, 'empty')
  if (voiceFile && !one("SELECT id FROM files WHERE id = ? AND person_id = ? AND created_by = ? AND mime LIKE 'audio/%'", voiceFile, personId, u.id)) {
    throw new HttpError(404, 'not_found')
  }
  const recipients = u.role === 'caregiver' ? [personId] : caregiversWithPerm(personId, 'family')
  if (!recipients.length) throw new HttpError(409, 'no_connection')
  const sender = one<{ photo: string | null }>('SELECT photo FROM users WHERE id = ?', u.id)
  const member = one<{ id: string; photo: string | null }>('SELECT id, photo FROM family_members WHERE person_id = ? AND (linked_user_id = ? OR name = ?) LIMIT 1', personId, u.id, u.name)
  const deliveries = await Promise.all(recipients.map((userId) => {
    const recipient = one<{ language: string; is_demo: number }>('SELECT language, is_demo FROM users WHERE id = ?', userId)
    const lang = asLang(recipient?.language)
    const fromName = u.is_demo ? demoText(u.name, lang) : u.name
    return notify({
      userId, personId,
      type: 'family_note',
      title: (recipient?.is_demo ? st(lang, 'demo_prefix') : '') + st(lang, 'message_title', { name: fromName }),
      body: text || VOICE_NOTE[lang],
      url: u.role === 'caregiver' ? '/p/home' : '/c/notifications',
      data: {
        fromName, fromId: u.id, memberId: member?.id || null,
        photo: req.body?.photo || null, senderPhoto: member?.photo || sender?.photo || null,
        ...(voiceFile ? { voiceFile, hasText: !!text } : {}),
      },
    })
  }))
  logActivity(personId, u.id, 'family_note_sent', { text: text.slice(0, 60), voice: !!voiceFile })
  res.json({ ok: true, delivery: deliveries[0] })
})

notesRouter.get('/', (req, res) => {
  const personId = resolvePerson(req)
  const person = one<{ is_demo: number }>('SELECT is_demo FROM users WHERE id = ?', personId)
  const rows = all<any>("SELECT * FROM notifications WHERE user_id = ? AND type = 'family_note' AND created_at > ? ORDER BY created_at DESC LIMIT 5", personId, now() - 3 * 86400e3)
  const result = {
    notes: rows.map((r) => {
      const d = j<any>(r.data, {})
      return {
        id: r.id, text: d.hasText === false ? '' : r.body, fromName: d.fromName, memberId: d.memberId,
        photo: signedFileUrl(d.photo), senderPhoto: signedFileUrl(d.senderPhoto), audioUrl: signedFileUrl(d.voiceFile),
        readAt: r.read_at, createdAt: r.created_at,
      }
    }),
  }
  res.json(person?.is_demo ? localizeDemoData(result, asLang(req.user!.language)) : result)
})
