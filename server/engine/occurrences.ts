import { all, one, run, id, now, j } from '../db.ts'
import { addDays, localDate, weekdayOf, zonedToUtc } from '../time.ts'

export type Task = {
  id: string
  person_id: string
  title: string
  description: string | null
  category: string
  priority: string
  time: string
  start_date: string
  recurrence: 'none' | 'daily' | 'weekly'
  weekdays: string
  photo: string | null
  voice_reminder: number
  repeat_interval_min: number | null
  max_repeats: number | null
  escalate: number
  routine_id: string | null
  active: number
  created_by: string | null
  created_at: number
  updated_at: number
}

export function occursOn(t: Task, date: string): boolean {
  if (date < t.start_date) return false
  if (t.recurrence === 'none') return date === t.start_date
  if (t.recurrence === 'daily') return true
  const days = j<number[]>(t.weekdays, [])
  return days.includes(weekdayOf(date))
}

/** Idempotently creates occurrences for today and the next `days` days (UNIQUE(task_id, scheduled_at)). */
export function materialize(personId: string, tz: string, days = 2, at = now()) {
  const tasks = all<Task>('SELECT * FROM tasks WHERE person_id = ? AND active = 1', personId)
  const today = localDate(at, tz)
  for (let d = 0; d < days; d++) {
    const date = addDays(today, d)
    for (const t of tasks) {
      if (!occursOn(t, date)) continue
      const ts = zonedToUtc(date, t.time, tz)
      // Don't create already-past occurrences for tasks created after that moment (avoid instant spam),
      // except one-off tasks created for "now-ish" (within 2 minutes).
      if (ts < Math.max(t.created_at, t.updated_at) - 2 * 60000) continue
      run(
        `INSERT OR IGNORE INTO task_occurrences (id, task_id, person_id, scheduled_at, local_date, status, next_attempt_at, updated_at)
         VALUES (?,?,?,?,?, 'scheduled', ?, ?)`,
        id(), t.id, personId, ts, date, ts, now(),
      )
    }
  }
}

/** After a task edit: drop future not-yet-fired occurrences and rebuild. */
export function rebuildTask(taskId: string, tz: string) {
  const t = one<Task>('SELECT * FROM tasks WHERE id = ?', taskId)
  if (!t) return
  run("DELETE FROM task_occurrences WHERE task_id = ? AND status = 'scheduled'", taskId)
  if (t.active) materialize(t.person_id, tz)
}
