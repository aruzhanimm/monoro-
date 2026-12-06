import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { config } from './config.ts'

mkdirSync(config.dataDir, { recursive: true })
mkdirSync(join(config.dataDir, 'uploads'), { recursive: true })

export const dbPath = process.env.DB_FILE || resolve(config.dataDir, 'esim.sqlite')
export const db = new DatabaseSync(dbPath)
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 4000;')

export const id = () => randomUUID()
export const now = () => Date.now()

/**
 * Schema. Every person-owned row carries person_id; every API read/write goes through
 * access.ts which checks the caller is that person or an *active* connected caregiver
 * with the right permission (server-side equivalent of Row Level Security).
 */
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('person','caregiver')),
  name TEXT NOT NULL,
  phone TEXT,
  photo TEXT,
  relation TEXT,
  language TEXT NOT NULL DEFAULT 'ru',
  timezone TEXT NOT NULL DEFAULT 'Asia/Almaty',
  is_demo INTEGER NOT NULL DEFAULT 0,
  token_version INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS user_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  preferred_address TEXT,
  birth_date TEXT,
  about TEXT,
  habits TEXT NOT NULL DEFAULT '[]',
  hobbies TEXT NOT NULL DEFAULT '[]',
  trusted_contact_name TEXT,
  trusted_contact_phone TEXT,
  onboarding_done INTEGER NOT NULL DEFAULT 0,
  adaptive_consent INTEGER NOT NULL DEFAULT 0,
  questionnaire TEXT
);
CREATE TABLE IF NOT EXISTS preferences (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data TEXT NOT NULL DEFAULT '{}',
  updated_at INTEGER NOT NULL,
  updated_by TEXT
);
CREATE TABLE IF NOT EXISTS caregiver_connections (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  caregiver_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  relation TEXT,
  status TEXT NOT NULL CHECK (status IN ('pending','active','revoked')),
  permissions TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  approved_at INTEGER,
  revoked_at INTEGER,
  UNIQUE (person_id, caregiver_id)
);
CREATE TABLE IF NOT EXISTS invitations (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  used_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mime TEXT NOT NULL,
  path TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS family_members (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  relation TEXT NOT NULL,
  description TEXT,
  important_info TEXT,
  phone TEXT,
  photo TEXT,
  voice_file TEXT,
  voice_note TEXT,
  linked_user_id TEXT,
  sort INTEGER NOT NULL DEFAULT 0,
  created_by TEXT,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS memories (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  date_label TEXT,
  date_sort TEXT,
  photo TEXT,
  audio_file TEXT,
  participants TEXT NOT NULL DEFAULT '[]',
  confirmed INTEGER NOT NULL DEFAULT 1,
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS scheduled_events (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  kind TEXT NOT NULL DEFAULT 'visit',
  starts_at INTEGER NOT NULL,
  ends_at INTEGER,
  location TEXT,
  participants TEXT NOT NULL DEFAULT '[]',
  host_member_id TEXT,
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','confirmed','cancelled')),
  remind_before_min INTEGER NOT NULL DEFAULT 60,
  reminded_at INTEGER,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_events_person ON scheduled_events(person_id, starts_at);
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  category TEXT NOT NULL DEFAULT 'personal',
  priority TEXT NOT NULL DEFAULT 'normal',
  time TEXT NOT NULL,
  start_date TEXT NOT NULL,
  recurrence TEXT NOT NULL DEFAULT 'daily' CHECK (recurrence IN ('none','daily','weekly')),
  weekdays TEXT NOT NULL DEFAULT '[]',
  photo TEXT,
  voice_reminder INTEGER NOT NULL DEFAULT 1,
  repeat_interval_min REAL,
  max_repeats INTEGER,
  escalate INTEGER NOT NULL DEFAULT 1,
  routine_id TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS task_occurrences (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scheduled_at INTEGER NOT NULL,
  local_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled',
  attempts INTEGER NOT NULL DEFAULT 0,
  snoozes INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER,
  snoozed_until INTEGER,
  escalated_at INTEGER,
  confirmed_at INTEGER,
  confirmed_by TEXT,
  confirm_source TEXT,
  updated_at INTEGER NOT NULL,
  UNIQUE (task_id, scheduled_at)
);
CREATE INDEX IF NOT EXISTS ix_occ_due ON task_occurrences(status, next_attempt_at);
CREATE INDEX IF NOT EXISTS ix_occ_person ON task_occurrences(person_id, local_date);
CREATE TABLE IF NOT EXISTS task_confirmations (
  id TEXT PRIMARY KEY,
  occurrence_id TEXT NOT NULL REFERENCES task_occurrences(id) ON DELETE CASCADE,
  user_id TEXT,
  action TEXT NOT NULL,
  source TEXT,
  note TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS reminders (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ref_type TEXT NOT NULL,
  ref_id TEXT NOT NULL,
  attempt_no INTEGER NOT NULL,
  recipient_id TEXT NOT NULL,
  channel TEXT NOT NULL,
  status TEXT NOT NULL,
  detail TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE (ref_type, ref_id, attempt_no, recipient_id, channel)
);
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  person_id TEXT,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  data TEXT NOT NULL DEFAULT '{}',
  read_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_notif_user ON notifications(user_id, created_at);
CREATE TABLE IF NOT EXISTS activity_logs (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  actor_id TEXT,
  type TEXT NOT NULL,
  data TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_activity_person ON activity_logs(person_id, created_at);
CREATE TABLE IF NOT EXISTS guided_routines (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT 'sun',
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS routine_steps (
  id TEXT PRIMARY KEY,
  routine_id TEXT NOT NULL REFERENCES guided_routines(id) ON DELETE CASCADE,
  idx INTEGER NOT NULL,
  text TEXT NOT NULL,
  icon TEXT
);
CREATE TABLE IF NOT EXISTS assistant_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lang TEXT,
  started_at INTEGER NOT NULL,
  last_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS assistant_messages (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES assistant_sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  tools TEXT,
  latency_ms INTEGER,
  engine TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  ua TEXT,
  created_at INTEGER NOT NULL,
  last_ok_at INTEGER,
  failures INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS help_requests (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  message TEXT,
  status TEXT NOT NULL DEFAULT 'sent',
  delivered_count INTEGER NOT NULL DEFAULT 0,
  seen_by TEXT,
  seen_at INTEGER,
  resolved_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  room TEXT,
  integration TEXT NOT NULL DEFAULT 'webhook',
  status TEXT NOT NULL DEFAULT 'not_connected',
  ingest_token_hash TEXT,
  notify INTEGER NOT NULL DEFAULT 1,
  share_with_family INTEGER NOT NULL DEFAULT 1,
  simulated INTEGER NOT NULL DEFAULT 0,
  last_event_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS device_events (
  id TEXT PRIMARY KEY,
  device_id TEXT REFERENCES devices(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info',
  payload TEXT NOT NULL DEFAULT '{}',
  simulated INTEGER NOT NULL DEFAULT 0,
  reviewed_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS suggestions (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  patch TEXT NOT NULL,
  reason TEXT NOT NULL,
  evidence TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'open',
  decided_by TEXT,
  created_at INTEGER NOT NULL,
  decided_at INTEGER
);
`)
// Migrations for databases created before a column existed.
for (const sql of ['ALTER TABLE routine_steps ADD COLUMN photo TEXT']) {
  try {
    db.exec(sql)
  } catch {}
}

// ---------- tiny helpers ----------
type Row = Record<string, any>
export function one<T = Row>(sql: string, ...params: any[]): T | undefined {
  return db.prepare(sql).get(...params) as T | undefined
}
export function all<T = Row>(sql: string, ...params: any[]): T[] {
  return db.prepare(sql).all(...params) as T[]
}
export function run(sql: string, ...params: any[]) {
  return db.prepare(sql).run(...params)
}
export function tx<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const r = fn()
    db.exec('COMMIT')
    return r
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
export const j = <T = any>(s: string | null | undefined, fallback: T): T => {
  if (!s) return fallback
  try {
    return JSON.parse(s) as T
  } catch {
    return fallback
  }
}

export function logActivity(personId: string, actorId: string | null, type: string, data: Row = {}) {
  run('INSERT INTO activity_logs (id, person_id, actor_id, type, data, created_at) VALUES (?,?,?,?,?,?)', id(), personId, actorId, type, JSON.stringify(data), now())
}
