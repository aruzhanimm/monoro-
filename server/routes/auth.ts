import { Router } from 'express'
import { one, run, id, now, tx, j, logActivity } from '../db.ts'
import { hashPassword, verifyPassword, issueSession, requireAuth, HttpError, rateLimit, signedFileUrl } from '../auth.ts'
import { getPrefs, savePrefs } from '../prefs.ts'
import { asLang } from '../i18n.ts'
import { isValidTz } from '../time.ts'
import { config } from '../config.ts'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { all } from '../db.ts'
import { localizeDemoData } from '../seed/demo.ts'

export const authRouter = Router()

const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)

export function publicUser(userId: string) {
  const u = one<any>('SELECT id, email, role, name, phone, photo, relation, language, timezone, is_demo, created_at FROM users WHERE id = ?', userId)
  if (!u) return null
  const p = one<any>('SELECT * FROM user_profiles WHERE user_id = ?', userId)
  const result = {
    ...u,
    photo: signedFileUrl(u.photo),
    isDemo: !!u.is_demo,
    profile: p
      ? {
          preferredAddress: p.preferred_address,
          birthDate: p.birth_date,
          about: p.about,
          habits: j(p.habits, []),
          hobbies: j(p.hobbies, []),
          trustedContactName: p.trusted_contact_name,
          trustedContactPhone: p.trusted_contact_phone,
          onboardingDone: !!p.onboarding_done,
          questionnaire: j(p.questionnaire, null),
        }
      : null,
    prefs: getPrefs(userId),
  }
  return u.is_demo ? localizeDemoData(result, asLang(u.language)) : result
}

authRouter.post('/register', (req, res) => {
  rateLimit(`reg:${req.ip}`, 20, 60 * 60 * 1000)
  const { email, password, role, name, language, timezone, relation, phone } = req.body || {}
  const em = String(email || '').trim().toLowerCase()
  if (!emailOk(em)) throw new HttpError(400, 'invalid_email')
  if (String(password || '').length < 6) throw new HttpError(400, 'weak_password')
  if (!['person', 'caregiver'].includes(role)) throw new HttpError(400, 'invalid_role')
  if (!String(name || '').trim()) throw new HttpError(400, 'name_required')
  if (one('SELECT 1 FROM users WHERE email = ?', em)) throw new HttpError(409, 'email_taken')
  const uid = id()
  const tz = isValidTz(timezone) ? timezone : 'Asia/Almaty'
  tx(() => {
    run(
      'INSERT INTO users (id, email, password_hash, role, name, phone, relation, language, timezone, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      uid, em, hashPassword(password), role, String(name).trim().slice(0, 60), phone || null, relation || null, asLang(language), tz, now(),
    )
    run('INSERT INTO user_profiles (user_id, preferred_address) VALUES (?, ?)', uid, String(name).trim().slice(0, 60))
  })
  savePrefs(uid, {}, uid)
  if (role === 'person') logActivity(uid, uid, 'account_created', {})
  const v = one<any>('SELECT token_version FROM users WHERE id = ?', uid)
  res.json({ token: issueSession(uid, v.token_version), user: publicUser(uid) })
})

authRouter.post('/login', (req, res) => {
  const em = String(req.body?.email || '').trim().toLowerCase()
  rateLimit(`login:${req.ip}:${em}`, 10, 10 * 60 * 1000)
  const u = one<any>('SELECT id, password_hash, token_version FROM users WHERE email = ?', em)
  if (!u || !verifyPassword(String(req.body?.password || ''), u.password_hash)) throw new HttpError(401, 'invalid_credentials')
  res.json({ token: issueSession(u.id, u.token_version), user: publicUser(u.id) })
})

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: publicUser(req.user!.id) })
})

authRouter.patch('/me', requireAuth, (req, res) => {
  const b = req.body || {}
  const u = req.user!
  if (b.name !== undefined) run('UPDATE users SET name = ? WHERE id = ?', String(b.name).trim().slice(0, 60) || u.name, u.id)
  if (b.phone !== undefined) run('UPDATE users SET phone = ? WHERE id = ?', b.phone || null, u.id)
  if (b.relation !== undefined) run('UPDATE users SET relation = ? WHERE id = ?', b.relation || null, u.id)
  if (b.photo !== undefined) run('UPDATE users SET photo = ? WHERE id = ?', b.photo || null, u.id)
  if (b.language !== undefined) run('UPDATE users SET language = ? WHERE id = ?', asLang(b.language), u.id)
  if (b.timezone !== undefined && isValidTz(b.timezone)) run('UPDATE users SET timezone = ? WHERE id = ?', b.timezone, u.id)
  if (b.profile) {
    const p = b.profile
    const map: Record<string, string> = {
      preferredAddress: 'preferred_address',
      birthDate: 'birth_date',
      about: 'about',
      trustedContactName: 'trusted_contact_name',
      trustedContactPhone: 'trusted_contact_phone',
    }
    for (const [k, col] of Object.entries(map)) if (p[k] !== undefined) run(`UPDATE user_profiles SET ${col} = ? WHERE user_id = ?`, p[k] || null, u.id)
    if (Array.isArray(p.habits)) run('UPDATE user_profiles SET habits = ? WHERE user_id = ?', JSON.stringify(p.habits.slice(0, 30)), u.id)
    if (Array.isArray(p.hobbies)) run('UPDATE user_profiles SET hobbies = ? WHERE user_id = ?', JSON.stringify(p.hobbies.slice(0, 30)), u.id)
    if (p.onboardingDone !== undefined) run('UPDATE user_profiles SET onboarding_done = ? WHERE user_id = ?', p.onboardingDone ? 1 : 0, u.id)
    if (p.questionnaire !== undefined) run('UPDATE user_profiles SET questionnaire = ? WHERE user_id = ?', JSON.stringify(p.questionnaire), u.id)
  }
  if (b.prefs) savePrefs(u.id, b.prefs, u.id)
  res.json({ user: publicUser(u.id) })
})

authRouter.post('/logout-all', requireAuth, (req, res) => {
  run('UPDATE users SET token_version = token_version + 1 WHERE id = ?', req.user!.id)
  res.json({ ok: true })
})

/** Right to erasure: removes the account and everything it owns (cascade) + uploaded files. */
authRouter.delete('/me', requireAuth, (req, res) => {
  const u = req.user!
  if (!verifyPassword(String(req.body?.password || ''), one<any>('SELECT password_hash FROM users WHERE id = ?', u.id).password_hash) && !u.is_demo)
    throw new HttpError(401, 'invalid_credentials')
  const files = all<{ path: string }>('SELECT path FROM files WHERE person_id = ?', u.id)
  run('DELETE FROM users WHERE id = ?', u.id)
  for (const f of files) rmSync(join(config.dataDir, 'uploads', f.path), { force: true })
  res.json({ ok: true })
})
