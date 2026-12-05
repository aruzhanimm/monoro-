import { all, one, run, tx, j, now, logActivity } from '../db.ts'
import { localDate, addDays, zonedToUtc, localTime } from '../time.ts'
import { fmtDate, fmtTime, type Lang } from '../i18n.ts'
import { materialize, rebuildTask } from '../engine/occurrences.ts'
import { actOnOccurrence } from '../engine/reminders.ts'
import { createTask } from '../routes/data.ts'
import { demoText, localizeDemoData } from '../seed/demo.ts'
import { broadcastChange } from '../realtime.ts'

export type ToolCtx = { personId: string; tz: string; lang: Lang; ui: any[]; used: string[]; demo?: boolean }

const RELATION_WORDS: Record<string, string[]> = {
  daughter: ['дочь', 'дочка', 'дочер', 'доченьк', 'daughter', 'қыз', 'қызым'],
  son: ['сын', 'сыноч', 'son', 'ұл', 'ұлым'],
  granddaughter: ['внучк', 'granddaughter', 'немере', 'немерем', 'внучата'],
  grandson: ['внук', 'grandson', 'немере', 'немерем'],
  husband: ['муж', 'husband', 'жолдас', 'күйеу'],
  wife: ['жена', 'wife', 'әйел'],
  sister: ['сестр', 'sister', 'әпке', 'сіңлі', 'апа'],
  brother: ['брат', 'brother', 'аға', 'іні'],
  friend: ['подруг', 'друг', 'friend', 'құрбы', 'дос'],
  neighbor: ['сосед', 'neighbo', 'көрші'],
  doctor: ['врач', 'доктор', 'doctor', 'дәрігер'],
  caregiver: ['сиделк', 'помощниц', 'carer', 'caregiver', 'көмекші'],
  daughter_in_law: ['невестк', 'сноха', 'daughter-in-law', 'келін'],
  son_in_law: ['зять', 'son-in-law', 'күйеу бала'],
}

const TR: Record<string, string> = {
  а: 'a', ә: 'a', б: 'b', в: 'v', г: 'g', ғ: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'i', к: 'k', қ: 'k', л: 'l', м: 'm', н: 'n', ң: 'n',
  о: 'o', ө: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ұ: 'u', ү: 'u', ф: 'f', х: 'h', һ: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'y', і: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya',
}
export const norm = (s: string) =>
  s
    .toLowerCase()
    .split('')
    .map((c) => TR[c] ?? c)
    .join('')
    .replace(/[^a-z0-9 ]/g, '')

export function findFamily(personId: string, query: string, demoLang?: Lang) {
  const members = all<any>('SELECT * FROM family_members WHERE person_id = ? ORDER BY sort', personId)
  const q = query.toLowerCase()
  const qn = norm(query)
  const byName = members.filter((m) => {
    const n = norm(m.name)
    const aliases = [n, ...(demoLang ? [norm(demoText(m.name, demoLang))] : [])]
    return aliases.some((alias) => {
      const first = alias.split(' ')[0]
      return qn.split(' ').some((w) => w.length >= 3 && (first.startsWith(w.slice(0, Math.max(3, w.length - 2))) || w.startsWith(first)))
    })
  })
  if (byName.length) return byName
  // Longest matching relation word wins ("grandson" must not also match "son").
  const hits = Object.entries(RELATION_WORDS).flatMap(([k, words]) => words.filter((w) => q.includes(w)).map((w) => ({ k, w })))
  const longest = Math.max(0, ...hits.map((h) => h.w.length))
  const rels = hits.filter((h) => !hits.some((o) => o.w.length > h.w.length && o.w.includes(h.w))).filter((h) => h.w.length >= Math.min(longest, 4) || h.w.length === longest).map((h) => h.k)
  return members.filter((m) => rels.includes(m.relation))
}

function memberFacts(m: any, ctx: ToolCtx) {
  const next = one<any>(
    "SELECT * FROM scheduled_events WHERE person_id = ? AND host_member_id = ? AND starts_at > ? AND status != 'cancelled' ORDER BY starts_at LIMIT 1",
    ctx.personId, m.id, now(),
  )
  return {
    member_id: m.id,
    name: m.name,
    relation: m.relation,
    description: m.description,
    important_info: m.important_info,
    has_phone: !!m.phone,
    has_photo: !!m.photo,
    has_voice_message: !!m.voice_file,
    next_visit: next ? { title: next.title, when: `${fmtDate(next.starts_at, ctx.tz, ctx.lang)} ${fmtTime(next.starts_at, ctx.tz, ctx.lang)}`, status: next.status } : null,
  }
}

function occurrencesFor(ctx: ToolCtx, date: string) {
  const currentTime = now()
  return all<any>(
    `SELECT o.id, o.status, o.scheduled_at, o.confirmed_at, t.title, t.category FROM task_occurrences o JOIN tasks t ON t.id = o.task_id
      WHERE o.person_id = ? AND o.local_date = ? AND o.status != 'cancelled' ORDER BY o.scheduled_at`,
    ctx.personId, date,
  ).map((o) => ({
    occurrence_id: o.id,
    title: o.title,
    category: o.category,
    time: fmtTime(o.scheduled_at, ctx.tz, ctx.lang),
    is_upcoming: o.scheduled_at >= currentTime,
    status: o.status,
    status_meaning:
      o.status === 'done' ? 'confirmed by the user' : o.status === 'caregiver_confirmed' ? 'confirmed by family' : o.status === 'missed' ? 'not confirmed in time (unknown whether done)' : o.status === 'needs_help' ? 'user asked for help' : o.status === 'snoozed' ? 'postponed' : o.scheduled_at >= currentTime ? 'planned, occurrence is upcoming' : 'waiting for confirmation',
  }))
}

function eventsBetween(ctx: ToolCtx, from: number, to: number) {
  const currentTime = now()
  return all<any>("SELECT * FROM scheduled_events WHERE person_id = ? AND starts_at >= ? AND starts_at < ? AND status != 'cancelled' ORDER BY starts_at", ctx.personId, from, to).map((e) => {
    const host = e.host_member_id ? one<any>('SELECT id, name, relation FROM family_members WHERE id = ? AND person_id = ?', e.host_member_id, ctx.personId) : null
    return {
      event_id: e.id,
      is_today: localDate(e.starts_at, ctx.tz) === localDate(currentTime, ctx.tz),
      is_upcoming: e.starts_at >= currentTime,
      title: e.title,
      kind: e.kind,
      date: fmtDate(e.starts_at, ctx.tz, ctx.lang),
      time: fmtTime(e.starts_at, ctx.tz, ctx.lang),
      location: e.location,
      status: e.status === 'confirmed' ? 'confirmed' : 'planned (not yet confirmed)',
      with: host ? { member_id: host.id, name: host.name, relation: host.relation } : null,
      description: e.description,
    }
  })
}

const dateArg = (ctx: ToolCtx, d?: string) => {
  const today = localDate(now(), ctx.tz)
  if (!d || d === 'today') return today
  if (d === 'tomorrow') return addDays(today, 1)
  if (d === 'yesterday') return addDays(today, -1)
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : today
}

const REMINDER_TIME = {
  in_minutes: { type: 'number', description: 'How many minutes from now' },
  time: { type: 'string', description: 'Local time in HH:MM' },
  date: { type: 'string', description: '"today", "tomorrow", or a future local date YYYY-MM-DD. Only used with time.' },
} as const

function reminderTime(ctx: ToolCtx, args: any, currentTime: number) {
  const minutes = Number(args?.in_minutes)
  if (Number.isFinite(minutes) && minutes > 0) {
    return Math.ceil((currentTime + Math.min(1440, Math.max(1, minutes)) * 60000) / 60000) * 60000
  }
  if (!/^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(args?.time || '')) return null
  const date = dateArg(ctx, args.date)
  const time = args.time.padStart(5, '0')
  const requested = zonedToUtc(date, time, ctx.tz)
  return requested <= currentTime && !args.date ? zonedToUtc(addDays(date, 1), time, ctx.tz) : requested
}

export const TOOL_DEFS = [
  { name: 'get_current_datetime', description: 'Current local date, weekday, time and part of day for the user.', parameters: { type: 'object', properties: {} } },
  {
    name: 'get_schedule',
    description: "The user's activities and visits for a day, including what remains today. Includes task confirmation status and whether visits are upcoming.",
    parameters: { type: 'object', properties: {
      date: { type: 'string', description: "'today' | 'tomorrow' | 'yesterday' | YYYY-MM-DD" },
      remaining_only: { type: 'boolean', description: 'Set to true when asked what is left. Excludes past visits and tasks that are finished or no longer pending.' },
    } },
  },
  {
    name: 'get_upcoming_events',
    description: 'Upcoming visits, meetings and appointments (from the family calendar). Use for "who is coming", "when will my daughter come".',
    parameters: { type: 'object', properties: { days: { type: 'number', description: 'How many days ahead, default 7' }, member: { type: 'string', description: 'Optional name or relation to filter' } } },
  },
  {
    name: 'get_family_member',
    description: 'Verified facts about a close person, by name or relation word (e.g. "Алина", "дочь", "son", "немерем").',
    parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
  },
  { name: 'list_family', description: 'All close people saved by the family, with relation.', parameters: { type: 'object', properties: {} } },
  { name: 'get_profile', description: "The user's own saved profile: preferred name, habits, hobbies, notes.", parameters: { type: 'object', properties: {} } },
  {
    name: 'search_memories',
    description: 'Search confirmed family memories (photos and stories added by family).',
    parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
  },
  {
    name: 'get_task_status',
    description: 'Whether a specific activity today was confirmed (e.g. breakfast, medicine, walk).',
    parameters: { type: 'object', properties: { query: { type: 'string', description: 'Activity title or category word' } }, required: ['query'] },
  },
  {
    name: 'request_task_confirmation',
    description: 'Show the user a big button to confirm an activity themselves. Never mark tasks done on your own.',
    parameters: { type: 'object', properties: { occurrence_id: { type: 'string' } }, required: ['occurrence_id'] },
  },
  {
    name: 'snooze_reminder',
    description: 'Postpone a pending reminder when the user asks for later.',
    parameters: { type: 'object', properties: { occurrence_id: { type: 'string' } }, required: ['occurrence_id'] },
  },
  {
    name: 'create_personal_reminder',
    description: 'Create a simple one-time personal reminder for the user (NOT medication). Use in_minutes OR time (HH:MM, today).',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        ...REMINDER_TIME,
        category: { type: 'string', enum: ['walk', 'meal', 'water', 'rest', 'chores', 'personal', 'meeting'] },
      },
      required: ['title'],
    },
  },
  {
    name: 'reschedule_personal_reminder',
    description: 'Move one of the user’s own future, one-time reminders. Use an occurrence_id from get_schedule and the new time. Does not change family or medical reminders.',
    parameters: {
      type: 'object',
      properties: { occurrence_id: { type: 'string' }, ...REMINDER_TIME },
      required: ['occurrence_id'],
    },
  },
  {
    name: 'request_caregiver_contact',
    description: 'Offer the user buttons to call or notify a close person. Use when user wants to contact family or needs help.',
    parameters: { type: 'object', properties: { member: { type: 'string', description: 'Optional name or relation' }, reason: { type: 'string', enum: ['call', 'help', 'callback', 'message'] } } },
  },
  {
    name: 'show_family_photo',
    description: 'Display the saved photo of a close person on screen.',
    parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
  },
] as const

export async function runTool(name: string, args: any, ctx: ToolCtx): Promise<any> {
  ctx.used.push(name)
  const value = await executeTool(name, args, ctx)
  return ctx.demo ? localizeDemoData(value, ctx.lang) : value
}

async function executeTool(name: string, args: any, ctx: ToolCtx): Promise<any> {
  const demoLang = ctx.demo ? ctx.lang : undefined
  const t = now()
  switch (name) {
    case 'get_current_datetime': {
      const hh = Number(localTime(t, ctx.tz).slice(0, 2))
      return {
        date: fmtDate(t, ctx.tz, ctx.lang),
        time: fmtTime(t, ctx.tz, ctx.lang),
        year: localDate(t, ctx.tz).slice(0, 4),
        part_of_day: hh < 5 ? 'night' : hh < 12 ? 'morning' : hh < 17 ? 'afternoon' : hh < 22 ? 'evening' : 'night',
        timezone: ctx.tz,
      }
    }
    case 'get_schedule': {
      const date = dateArg(ctx, args?.date)
      materialize(ctx.personId, ctx.tz, 3)
      const start = zonedToUtc(date, '00:00', ctx.tz)
      const end = zonedToUtc(addDays(date, 1), '00:00', ctx.tz)
      ctx.ui.push({ type: 'show_schedule', date })
      const activities = occurrencesFor(ctx, date)
      const visits = eventsBetween(ctx, start, end)
      const remaining = args?.remaining_only === true
      return {
        date: fmtDate(start + 12 * 3600e3, ctx.tz, ctx.lang),
        activities: remaining ? activities.filter((activity) =>
          (activity.status === 'scheduled' && activity.is_upcoming) || ['pending', 'snoozed', 'needs_help'].includes(activity.status),
        ) : activities,
        visits_and_appointments: remaining ? visits.filter((visit) => visit.is_upcoming) : visits,
      }
    }
    case 'get_upcoming_events': {
      const days = Math.min(30, Math.max(1, Number(args?.days) || 7))
      let ev = eventsBetween(ctx, t - 60 * 60 * 1000, t + days * 86400e3)
      if (args?.member) {
        const ids = findFamily(ctx.personId, String(args.member), demoLang).map((m) => m.id)
        ev = ev.filter((e) => e.with && ids.includes(e.with.member_id))
      }
      const first = ev.find((e) => e.with)
      if (first?.with) ctx.ui.push({ type: 'show_event', eventId: first.event_id, memberId: first.with.member_id })
      return { events: ev, note: ev.length ? undefined : 'No visits or appointments are saved for this period.' }
    }
    case 'get_family_member': {
      const found = findFamily(ctx.personId, String(args?.query || ''), demoLang)
      if (!found.length) return { found: false, note: 'No saved information about this person.' }
      if (found.length === 1) ctx.ui.push({ type: 'show_member', memberId: found[0].id })
      return { found: true, people: found.slice(0, 3).map((m) => memberFacts(m, ctx)) }
    }
    case 'list_family': {
      const ms = all<any>('SELECT * FROM family_members WHERE person_id = ? ORDER BY sort', ctx.personId)
      ctx.ui.push({ type: 'show_family' })
      return { people: ms.map((m) => ({ member_id: m.id, name: m.name, relation: m.relation, description: m.description })) }
    }
    case 'get_profile': {
      const u = one<any>('SELECT name FROM users WHERE id = ?', ctx.personId)
      const p = one<any>('SELECT * FROM user_profiles WHERE user_id = ?', ctx.personId)
      return { name: u?.name, preferred_address: p?.preferred_address, about: p?.about, habits: j(p?.habits, []), hobbies: j(p?.hobbies, []) }
    }
    case 'search_memories': {
      const q = norm(String(args?.query || ''))
      const words = q.split(' ').filter((w) => w.length >= 3)
      const ms = all<any>('SELECT * FROM memories WHERE person_id = ? AND confirmed = 1', ctx.personId)
      const fam = all<any>('SELECT id, name FROM family_members WHERE person_id = ?', ctx.personId)
      const scored = ms
        .map((m) => {
          const names = j<string[]>(m.participants, []).map((pid) => fam.find((f) => f.id === pid)?.name || '').join(' ')
          const memoryText = [m.title, m.description, m.date_label].filter(Boolean)
          const labels = ctx.demo ? localizeDemoData(memoryText, ctx.lang) : memoryText
          const hay = norm(`${labels.join(' ')} ${names}`)
          const score = words.reduce((s, w) => s + (hay.includes(w.slice(0, Math.max(3, w.length - 2))) ? 1 : 0), 0)
          return { m, names, score }
        })
        .filter((x) => x.score > 0 || !words.length)
        .sort((a, b) => b.score - a.score)
        .slice(0, 3)
      if (scored[0]) ctx.ui.push({ type: 'show_memory', memoryId: scored[0].m.id })
      return { memories: scored.map(({ m, names }) => ({ memory_id: m.id, title: m.title, when: m.date_label, description: m.description, people: names })), note: scored.length ? undefined : 'No matching confirmed memories.' }
    }
    case 'get_task_status': {
      const date = localDate(t, ctx.tz)
      const q = norm(String(args?.query || ''))
      const cat: Record<string, string[]> = {
        meal: ['zavtrak', 'obed', 'uzhin', 'eda', 'breakfast', 'lunch', 'dinner', 'meal', 'tamak', 'tangy as'],
        medication: ['lekarstv', 'tabletk', 'pill', 'medic', 'dari', 'tabletka'],
        water: ['voda', 'water', 'su ', 'su'],
        walk: ['progulk', 'gulya', 'walk', 'seruen'],
      }
      const cats = Object.entries(cat).filter(([, ws]) => ws.some((w) => q.includes(w))).map(([k]) => k)
      const list = occurrencesFor(ctx, date).filter((o) => cats.includes(o.category) || q.split(' ').some((w) => w.length > 3 && norm(o.title).includes(w.slice(0, w.length - 1))))
      return { date: 'today', matches: list, note: list.length ? undefined : 'No matching activity is planned today.' }
    }
    case 'request_task_confirmation': {
      const o = one<any>('SELECT id FROM task_occurrences WHERE id = ? AND person_id = ?', args?.occurrence_id, ctx.personId)
      if (!o) return { ok: false, error: 'unknown occurrence' }
      ctx.ui.push({ type: 'confirm_task', occurrenceId: o.id })
      return { ok: true, shown: 'A confirmation button is now on screen. The user must tap it.' }
    }
    case 'snooze_reminder': {
      const o = one<any>("SELECT id FROM task_occurrences WHERE id = ? AND person_id = ? AND status IN ('pending','scheduled','snoozed')", args?.occurrence_id, ctx.personId)
      if (!o) return { ok: false, error: 'nothing to postpone' }
      try {
        await actOnOccurrence(o.id, ctx.personId, 'snooze', 'assistant')
        return { ok: true }
      } catch (e: any) {
        return { ok: false, error: e.code || 'failed' }
      }
    }
    case 'create_personal_reminder': {
      const title = String(args?.title || '').trim().slice(0, 80)
      if (!title) return { ok: false, error: 'title required' }
      const previous = ctx.ui.find((item) => item.type === 'reminder_created')
      if (previous) return { ok: true, title: previous.title, time: previous.time, date: previous.date }
      if (args?.category === 'medication' || /таблет|лекарств|pill|medic|дәрі|tablet/i.test(title)) return { ok: false, error: 'Medication reminders can only be set by family. Suggest contacting family.' }
      const ts = reminderTime(ctx, args, t)
      if (!ts || ts <= t) return { ok: false, error: 'Ask for a valid future time.' }
      const date = localDate(ts, ctx.tz)
      const time = fmtTime(ts, ctx.tz, ctx.lang)
      const task = createTask(ctx.personId, ctx.personId, {
        title,
        category: args?.category || 'personal',
        time: localTime(ts, ctx.tz),
        startDate: date,
        recurrence: 'none',
      })
      ctx.ui.push({ type: 'reminder_created', taskId: task.id, title, time, date })
      return { ok: true, title, time, date }
    }
    case 'reschedule_personal_reminder': {
      const ts = reminderTime(ctx, args, t)
      if (!ts || ts <= t) return { ok: false, error: 'Ask for a valid future time.' }
      const date = localDate(ts, ctx.tz)
      const time = fmtTime(ts, ctx.tz, ctx.lang)
      const moved = tx(() => {
        const task = one<{ id: string; title: string }>(`
          SELECT t.id, t.title FROM tasks t JOIN task_occurrences o ON o.task_id = t.id
          WHERE o.id = ? AND o.status = 'scheduled' AND t.active = 1 AND t.recurrence = 'none'
            AND t.person_id = ? AND t.created_by = ? AND t.category != 'medication'
        `, args?.occurrence_id, ctx.personId, ctx.personId)
        if (!task) return null
        run('UPDATE tasks SET time = ?, start_date = ?, updated_at = ? WHERE id = ?', localTime(ts, ctx.tz), date, t, task.id)
        rebuildTask(task.id, ctx.tz)
        return task
      })
      if (!moved) return { ok: false, error: 'Only future personal reminders created by the user can be moved.' }
      logActivity(ctx.personId, ctx.personId, 'task_updated', { taskId: moved.id, title: moved.title, source: 'assistant' })
      broadcastChange(ctx.personId, ['today', 'calendar', 'tasks', 'activity'])
      ctx.ui.push({ type: 'reminder_updated', taskId: moved.id, title: moved.title, time, date })
      return { ok: true, title: moved.title, time, date }
    }
    case 'request_caregiver_contact': {
      const ms = args?.member ? findFamily(ctx.personId, String(args.member), demoLang) : all<any>('SELECT * FROM family_members WHERE person_id = ? AND phone IS NOT NULL ORDER BY sort LIMIT 3', ctx.personId)
      ctx.ui.push({ type: 'contact', reason: args?.reason || 'call', memberIds: ms.map((m) => m.id) })
      return { shown: 'Contact buttons are on screen (call / ask to call back / send help request). The user chooses.', people: ms.map((m) => ({ name: m.name, relation: m.relation, has_phone: !!m.phone })) }
    }
    case 'show_family_photo': {
      const found = findFamily(ctx.personId, String(args?.query || ''), demoLang)
      if (!found.length) return { ok: false, note: 'No saved person matches.' }
      ctx.ui.push({ type: 'show_member', memberId: found[0].id, photo: true })
      return { ok: true, shown: found[0].name, relation: found[0].relation, has_photo: !!found[0].photo }
    }
  }
  return { error: 'unknown tool' }
}
