import type { Request } from 'express'
import { all, one, j } from './db.ts'
import { HttpError } from './auth.ts'

export type Perm = 'schedule' | 'family' | 'activity' | 'settings' | 'alerts' | 'smarthome'
export const DEFAULT_PERMS: Record<Perm, boolean> = {
  schedule: true,
  family: true,
  activity: true,
  settings: true,
  alerts: true,
  smarthome: true,
}

export function activeConnection(personId: string, caregiverId: string) {
  return one<{ id: string; permissions: string; relation: string }>(
    "SELECT id, permissions, relation FROM caregiver_connections WHERE person_id = ? AND caregiver_id = ? AND status = 'active'",
    personId,
    caregiverId,
  )
}

/**
 * Central authorization gate (our "RLS"): returns the person_id the caller may act on.
 * - A supported person can only ever act on themselves.
 * - A caregiver must have an ACTIVE, person-approved connection, and the requested permission.
 */
export function resolvePerson(req: Request, perm?: Perm): string {
  const u = req.user
  if (!u) throw new HttpError(401, 'unauthorized')
  if (u.role === 'person') return u.id
  const requested = String(req.query.personId || req.headers['x-person-id'] || (req.body && req.body.personId) || '')
  let personId = requested
  if (!personId) {
    const first = one<{ person_id: string }>(
      "SELECT person_id FROM caregiver_connections WHERE caregiver_id = ? AND status = 'active' ORDER BY approved_at LIMIT 1",
      u.id,
    )
    if (!first) throw new HttpError(409, 'no_connection')
    personId = first.person_id
  }
  const c = activeConnection(personId, u.id)
  if (!c) throw new HttpError(403, 'forbidden')
  if (perm) {
    const perms = { ...DEFAULT_PERMS, ...j<Partial<Record<Perm, boolean>>>(c.permissions, {}) }
    if (!perms[perm]) throw new HttpError(403, 'permission_denied')
  }
  return personId
}

/** Everyone who should receive realtime updates / alerts for this person. */
export function householdUserIds(personId: string): string[] {
  const cg = all<{ caregiver_id: string }>(
    "SELECT caregiver_id FROM caregiver_connections WHERE person_id = ? AND status = 'active'",
    personId,
  ).map((r) => r.caregiver_id)
  return [personId, ...cg]
}

export function caregiversWithPerm(personId: string, perm: Perm): string[] {
  return all<{ caregiver_id: string; permissions: string }>(
    "SELECT caregiver_id, permissions FROM caregiver_connections WHERE person_id = ? AND status = 'active'",
    personId,
  )
    .filter((r) => ({ ...DEFAULT_PERMS, ...j(r.permissions, {}) } as any)[perm])
    .map((r) => r.caregiver_id)
}
