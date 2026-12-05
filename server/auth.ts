import { scryptSync, randomBytes, timingSafeEqual, createHmac, createHash } from 'node:crypto'
import type { Request, Response, NextFunction } from 'express'
import { config } from './config.ts'
import { one } from './db.ts'

export type AuthUser = {
  id: string
  role: 'person' | 'caregiver'
  name: string
  email: string
  language: string
  timezone: string
  is_demo: number
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser
    }
  }
}

export class HttpError extends Error {
  status: number
  code: string
  constructor(status: number, code: string, message?: string) {
    super(message || code)
    this.status = status
    this.code = code
  }
}

// ---------- passwords ----------
export function hashPassword(pw: string): string {
  const salt = randomBytes(16)
  const key = scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 })
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`
}
export function verifyPassword(pw: string, stored: string): boolean {
  const [alg, saltB64, keyB64] = stored.split('$')
  if (alg !== 'scrypt') return false
  const key = Buffer.from(keyB64, 'base64')
  const test = scryptSync(pw, Buffer.from(saltB64, 'base64'), key.length, { N: 16384, r: 8, p: 1 })
  return timingSafeEqual(key, test)
}

// ---------- compact signed tokens (HMAC-SHA256) ----------
const b64u = (b: Buffer | string) => Buffer.from(b).toString('base64url')
function sign(payload: object): string {
  const body = b64u(JSON.stringify(payload))
  const mac = createHmac('sha256', config.secret).update(body).digest('base64url')
  return `${body}.${mac}`
}
function verify<T>(token: string): T | null {
  const [body, mac] = String(token || '').split('.')
  if (!body || !mac) return null
  const expect = createHmac('sha256', config.secret).update(body).digest()
  const got = Buffer.from(mac, 'base64url')
  if (got.length !== expect.length || !timingSafeEqual(got, expect)) return null
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString()) as T & { exp?: number }
    if (p.exp && p.exp < Date.now()) return null
    return p
  } catch {
    return null
  }
}

export function issueSession(userId: string, tokenVersion: number) {
  return sign({ t: 'session', sub: userId, v: tokenVersion, exp: Date.now() + 1000 * 60 * 60 * 24 * 60 })
}

/** Short-lived token embedded into a push payload so the service worker can act on ONE occurrence. */
export function issueActionToken(userId: string, occurrenceId: string) {
  return sign({ t: 'act', sub: userId, occ: occurrenceId, exp: Date.now() + 1000 * 60 * 60 * 24 })
}
export function verifyActionToken(token: string) {
  const p = verify<{ t: string; sub: string; occ: string }>(token)
  return p && p.t === 'act' ? p : null
}

/** Signed, expiring URL for private files (photos / audio are never public). */
export function signedFileUrl(fileId: string | null | undefined): string | null {
  if (!fileId) return null
  if (fileId.startsWith('illu:') || fileId.startsWith('http') || /^\/assets\/demo-family\/[a-z]+(?:-[a-z]+)*\.webp$/.test(fileId)) return fileId
  const exp = Date.now() + 1000 * 60 * 60 * 6
  const sig = createHmac('sha256', config.secret).update(`file:${fileId}:${exp}`).digest('base64url')
  return `/api/files/${fileId}?exp=${exp}&sig=${sig}`
}
export function verifyFileSig(fileId: string, exp: string, sig: string) {
  if (!exp || !sig || Number(exp) < Date.now()) return false
  const expect = createHmac('sha256', config.secret).update(`file:${fileId}:${exp}`).digest()
  const got = Buffer.from(sig, 'base64url')
  return got.length === expect.length && timingSafeEqual(got, expect)
}

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')

export function userFromToken(token: string | undefined): AuthUser | null {
  const p = verify<{ t: string; sub: string; v: number }>(token || '')
  if (!p || p.t !== 'session') return null
  const u = one<AuthUser & { token_version: number }>(
    'SELECT id, role, name, email, language, timezone, is_demo, token_version FROM users WHERE id = ?',
    p.sub,
  )
  if (!u || u.token_version !== p.v) return null
  const { token_version, ...rest } = u
  return rest
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const h = req.headers.authorization || ''
  const token = h.startsWith('Bearer ') ? h.slice(7) : undefined
  const u = userFromToken(token)
  if (!u) return next(new HttpError(401, 'unauthorized'))
  req.user = u
  next()
}

// ---------- naive in-memory rate limiter (per key) ----------
const buckets = new Map<string, { n: number; reset: number }>()
export function rateLimit(key: string, max: number, windowMs: number) {
  const t = Date.now()
  const b = buckets.get(key)
  if (!b || b.reset < t) {
    buckets.set(key, { n: 1, reset: t + windowMs })
    return
  }
  b.n++
  if (b.n > max) throw new HttpError(429, 'too_many_requests')
}
