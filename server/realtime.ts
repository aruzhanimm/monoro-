import type { Response } from 'express'
import { householdUserIds } from './access.ts'

/** Server-Sent Events hub: one stream per open client, keyed by user id. */
const clients = new Map<string, Set<Response>>()

export function addClient(userId: string, res: Response) {
  if (!clients.has(userId)) clients.set(userId, new Set())
  clients.get(userId)!.add(res)
  res.on('close', () => clients.get(userId)?.delete(res))
}

export function sendTo(userId: string, event: string, data: unknown) {
  const set = clients.get(userId)
  if (!set) return 0
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
  for (const r of set) r.write(msg)
  return set.size
}

/** Tell everyone in a household that some topic changed (clients refetch). */
export function broadcastChange(personId: string, topics: string[], extra: Record<string, unknown> = {}) {
  for (const uid of householdUserIds(personId)) sendTo(uid, 'change', { personId, topics, ...extra })
}

export function onlineCount(userId: string) {
  return clients.get(userId)?.size || 0
}

setInterval(() => {
  for (const set of clients.values()) for (const r of set) r.write('event: ping\ndata: {}\n\n')
}, 15000).unref()
