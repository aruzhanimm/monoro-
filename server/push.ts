import webpush from 'web-push'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { config } from './config.ts'
import { all, one, run, id, now, j } from './db.ts'
import { sendTo } from './realtime.ts'

// ---------- VAPID ----------
function loadVapid() {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY)
    return { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY }
  const f = join(config.dataDir, 'vapid.json')
  if (existsSync(f)) return JSON.parse(readFileSync(f, 'utf8'))
  const k = webpush.generateVAPIDKeys()
  writeFileSync(f, JSON.stringify(k), { mode: 0o600 })
  return k
}
export const vapid = loadVapid() as { publicKey: string; privateKey: string }
webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@example.com', vapid.publicKey, vapid.privateKey)

export type PushPayload = {
  title: string
  body: string
  url: string
  tag?: string
  kind?: string
  image?: string
  actions?: { action: string; title: string }[]
  requireInteraction?: boolean
  actionToken?: string
  occurrenceId?: string
  renotify?: boolean
}

/** Sends a Web Push to every subscribed device of a user. Returns delivered count (accepted by push service). */
export async function pushToUser(userId: string, payload: PushPayload): Promise<{ ok: number; failed: number; subs: number }> {
  const subs = all<{ id: string; endpoint: string; p256dh: string; auth: string }>(
    'SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?',
    userId,
  )
  let ok = 0
  let failed = 0
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify(payload),
          { TTL: 60 * 60 * 6, urgency: 'high', topic: payload.tag?.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) || undefined },
        )
        ok++
        run('UPDATE push_subscriptions SET last_ok_at = ?, failures = 0 WHERE id = ?', now(), s.id)
      } catch (e: any) {
        failed++
        const code = e?.statusCode
        if (code === 404 || code === 410) run('DELETE FROM push_subscriptions WHERE id = ?', s.id)
        else run('UPDATE push_subscriptions SET failures = failures + 1 WHERE id = ?', s.id)
        console.warn('[push] failed', code || e?.message)
      }
    }),
  )
  return { ok, failed, subs: subs.length }
}

async function telegram(userId: string, text: string) {
  if (!config.telegramToken) return false
  const p = one<{ data: string }>('SELECT data FROM preferences WHERE user_id = ?', userId)
  const chat = j<any>(p?.data, {}).telegramChatId
  if (!chat) return false
  try {
    const r = await fetch(`https://api.telegram.org/bot${config.telegramToken}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text }),
    })
    return r.ok
  } catch {
    return false
  }
}

export type NotifyInput = {
  userId: string
  personId: string
  type: string
  title: string
  body: string
  url: string
  data?: Record<string, unknown>
  push?: Partial<PushPayload>
  /** Dedup key: identical (refType, refId, attempt, recipient) is only ever delivered once. */
  ref?: { type: string; id: string; attempt: number }
}

export type DeliveryResult = { duplicate: boolean; inApp: boolean; realtime: number; push: number; pushFailed: number; subs: number; telegram: boolean }

/**
 * Single delivery path for every notification: in-app record + realtime + Web Push (+ Telegram fallback).
 * The reminders table UNIQUE constraint makes delivery idempotent across scheduler ticks / restarts.
 */
export async function notify(n: NotifyInput): Promise<DeliveryResult> {
  if (n.ref) {
    const claim = run(
      'INSERT OR IGNORE INTO reminders (id, person_id, ref_type, ref_id, attempt_no, recipient_id, channel, status, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
      id(), n.personId, n.ref.type, n.ref.id, n.ref.attempt, n.userId, 'any', 'claimed', now(),
    )
    if (Number(claim.changes) === 0) return { duplicate: true, inApp: false, realtime: 0, push: 0, pushFailed: 0, subs: 0, telegram: false }
  }
  const nid = id()
  run(
    'INSERT INTO notifications (id, user_id, person_id, type, title, body, data, created_at) VALUES (?,?,?,?,?,?,?,?)',
    nid, n.userId, n.personId, n.type, n.title, n.body, JSON.stringify({ url: n.url, ...(n.data || {}) }), now(),
  )
  const realtime = sendTo(n.userId, 'notification', { id: nid, type: n.type, title: n.title, body: n.body, url: n.url, data: n.data || {} })
  const p = await pushToUser(n.userId, { title: n.title, body: n.body, url: n.url, tag: n.type, kind: n.type, ...n.push })
  let tg = false
  if (p.ok === 0 && n.type !== 'reminder') tg = await telegram(n.userId, `${n.title}\n${n.body}`)
  if (n.ref) {
    run(
      "UPDATE reminders SET status = ?, detail = ?, channel = 'any' WHERE ref_type = ? AND ref_id = ? AND attempt_no = ? AND recipient_id = ? AND channel = 'any'",
      p.ok > 0 ? 'push_sent' : realtime > 0 ? 'in_app_live' : 'in_app_only',
      JSON.stringify({ pushOk: p.ok, pushFailed: p.failed, subs: p.subs, realtime, telegram: tg }),
      n.ref.type, n.ref.id, n.ref.attempt, n.userId,
    )
  }
  return { duplicate: false, inApp: true, realtime, push: p.ok, pushFailed: p.failed, subs: p.subs, telegram: tg }
}
