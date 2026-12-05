/**
 * "Basic mode" — deterministic intent engine used when OPENAI_API_KEY is missing or OpenAI fails.
 * Uses the SAME grounded tools as the LLM path, so answers still come only from the personal database.
 * The client labels these answers as basic mode.
 */
import type { Lang } from '../i18n.ts'
import { RELATION } from '../i18n.ts'
import { runTool, type ToolCtx } from './tools.ts'

const has = (t: string, ...rx: RegExp[]) => rx.some((r) => r.test(t))

const T = {
  noInfo: {
    ru: 'У меня пока нет этой информации. Хотите, я помогу связаться с вашим близким человеком?',
    en: "I don't have this information yet. Would you like me to help you contact someone close to you?",
    kk: 'Менде бұл туралы әзірге ақпарат жоқ. Жақын адамыңызбен байланысуға көмектесейін бе?',
  },
  today: { ru: 'Сегодня {date}.', en: 'Today is {date}.', kk: 'Бүгін {date}.' },
  time: { ru: 'Сейчас {time}.', en: 'It is {time} now.', kk: 'Қазір сағат {time}.' },
  nothingPlanned: { ru: 'На {day} дел не запланировано.', en: 'Nothing is planned for {day}.', kk: '{day} іс жоспарланбаған.' },
  planned: { ru: 'На {day} запланировано: {list}.', en: 'Planned for {day}: {list}.', kk: '{day} жоспарда: {list}.' },
  visitsNone: { ru: 'Пока никаких встреч не запланировано.', en: 'No visits are planned yet.', kk: 'Әзірге кездесу жоспарланбаған.' },
  visit: { ru: '{when}: {title}.', en: '{when}: {title}.', kk: '{when}: {title}.' },
  visitWho: { ru: '{date} в {time} к вам придёт {who}.', en: '{who} will come {date}, at {time}.', kk: '{date}, сағат {time}-да сізге {who} келеді.' },
  member: { ru: '{name} — {rel}. {desc} {imp}', en: '{name} is {relFull}. {desc} {imp}', kk: '{name} — {rel}. {desc} {imp}' },
  visitsNoneWho: { ru: 'На сегодня визит ({who}) не запланирован.', en: 'No visit from {who} is planned today.', kk: 'Бүгін {who} келуі жоспарланбаған.' },
  family: { ru: 'Ваши близкие: {list}.', en: 'Your close people: {list}.', kk: 'Жақындарыңыз: {list}.' },
  done: { ru: '«{title}» уже отмечено как выполненное.', en: '"{title}" is already marked as done.', kk: '«{title}» орындалды деп белгіленген.' },
  notYet: { ru: '«{title}» пока не отмечено. Хотите отметить сейчас?', en: '"{title}" is not marked yet. Would you like to mark it now?', kk: '«{title}» әлі белгіленбеген. Қазір белгілейік пе?' },
  unknownStatus: { ru: '«{title}» не было подтверждено. Если не уверены, лучше уточнить у близких.', en: '"{title}" was not confirmed. If you are unsure, it is best to check with family.', kk: '«{title}» расталмаған. Сенімсіз болсаңыз, жақындарыңыздан сұраңыз.' },
  contact: { ru: 'Конечно. Вот кнопки, чтобы связаться с близкими.', en: 'Of course. Here are buttons to contact your family.', kk: 'Әрине. Жақындарыңызбен байланысу түймелері осында.' },
  photo: { ru: 'Вот фотография: {name}.', en: 'Here is a photo of {name}.', kk: 'Міне, {name} суреті.' },
  remindOk: { ru: 'Хорошо. Я напомню в {time}: {title}.', en: 'Okay. I will remind you at {time}: {title}.', kk: 'Жақсы. Сағат {time}-да еске саламын: {title}.' },
  remindMed: { ru: 'Напоминания о лекарствах настраивают близкие. Хотите, я помогу с ними связаться?', en: 'Medicine reminders are set up by your family. Shall I help you contact them?', kk: 'Дәрі туралы еске салуды жақындарыңыз баптайды. Олармен байланысуға көмектесейін бе?' },
  greet: { ru: 'Здравствуйте! Я рядом. Можете спросить, какой сегодня день или какие у вас дела.', en: "Hello! I'm here. You can ask me what day it is or what you have planned.", kk: 'Сәлеметсіз бе! Мен осындамын. Бүгін қай күн екенін немесе қандай істер бар екенін сұрай аласыз.' },
  memory: { ru: 'Вот воспоминание: «{title}», {when}. {desc}', en: 'Here is a memory: "{title}", {when}. {desc}', kk: 'Міне, естелік: «{title}», {when}. {desc}' },
  dayToday: { ru: 'сегодня', en: 'today', kk: 'бүгін' },
  dayTomorrow: { ru: 'завтра', en: 'tomorrow', kk: 'ертең' },
} satisfies Record<string, Record<Lang, string>>

const f = (lang: Lang, k: keyof typeof T, v: Record<string, any> = {}) => {
  let s: string = T[k][lang]
  for (const [a, b] of Object.entries(v)) s = s.replaceAll(`{${a}}`, String(b ?? ''))
  s = s.replace(/\s+/g, ' ').trim()
  return s.charAt(0).toUpperCase() + s.slice(1)
}
const relWord = (rel: string, lang: Lang) => (RELATION[rel]?.[lang] || '').replace(/^(ваша|ваш|your) /, '') || rel

export async function basicAnswer(text: string, ctx: ToolCtx): Promise<string> {
  const t = text.toLowerCase().replace(/ё/g, 'е')
  const L = ctx.lang

  // remind me in N minutes / через час
  const inMin = /через (\d+)\s*мин|in (\d+)\s*min|(\d+)\s*минуттан/.exec(t)
  const inHour = /через (час|\d+\s*час)|in (an|one|\d+) hour|бір сағаттан|(\d+)\s*сағаттан/.exec(t)
  if (has(t, /напомни|remind me|еске сал/) && (inMin || inHour)) {
    const minutes = inMin ? Number(inMin[1] || inMin[2] || inMin[3]) : inHour ? 60 * (Number((inHour[0].match(/\d+/) || ['1'])[0]) || 1) : 60
    const title = /погуля|прогулк|walk|серуен/.test(t) ? (L === 'en' ? 'Walk' : L === 'kk' ? 'Серуендеу' : 'Прогулка') : /вод|water|су іш/.test(t) ? (L === 'en' ? 'Drink water' : L === 'kk' ? 'Су ішу' : 'Выпить воды') : L === 'en' ? 'Personal reminder' : L === 'kk' ? 'Жеке еске салу' : 'Личное напоминание'
    const r = await runTool('create_personal_reminder', { title, in_minutes: minutes, category: /walk|прогул|гуля|серуен/.test(t) ? 'walk' : 'personal' }, ctx)
    return r.ok ? f(L, 'remindOk', { time: r.time, title }) : f(L, 'remindMed')
  }
  if (has(t, /позвон|связат|call|contact|қоңырау|байланыс|помощ|help|көмек/)) {
    const member = /сын|son|ұл/.test(t) ? 'son' : /доч|daughter|қыз/.test(t) ? 'daughter' : /внуч|granddaughter|немере/.test(t) ? 'granddaughter' : undefined
    await runTool('request_caregiver_contact', { member, reason: /помощ|help|көмек/.test(t) ? 'help' : 'call' }, ctx)
    return f(L, 'contact')
  }
  if (has(t, /фото|photo|picture|сурет/)) {
    const r = await runTool('show_family_photo', { query: t }, ctx)
    return r.ok ? f(L, 'photo', { name: r.shown }) : f(L, 'noInfo')
  }
  if (has(t, /который час|сколько времени|what time|time is it|сағат неше/)) {
    const r = await runTool('get_current_datetime', {}, ctx)
    return f(L, 'time', { time: r.time })
  }
  if (has(t, /какой (сегодня )?день|какое (сегодня )?число|what day|what is the date|today'?s date|бүгін қай күн|қай күн|қандай күн/)) {
    const r = await runTool('get_current_datetime', {}, ctx)
    return `${f(L, 'today', { date: r.date })} ${f(L, 'time', { time: r.time })}`
  }
  if (has(t, /придет|приедет|придут|coming|will .* come|visit|келеді|келе ме|встреч/)) {
    const member = /внуч|granddaughter|grandson|немере/.test(t) ? 'granddaughter' : /доч|daughter|қыз/.test(t) ? 'daughter' : /сын|\bson\b|ұл/.test(t) ? 'son' : /муж|husband|жолдас|күйеу/.test(t) ? 'husband' : undefined
    const today = /сегодня|today|бүгін|вечером|tonight|кешке/.test(t)
    const r = await runTool('get_upcoming_events', { days: today ? 1 : 14, member }, ctx)
    const e = r.events?.find((x: any) => x.with) || r.events?.[0]
    if (!e && member) {
      const other = (await runTool('get_upcoming_events', { days: 1 }, ctx)).events?.find((x: any) => x.with)
      const who = (RELATION[member]?.[L] || member).replace(/^(ваша|ваш|your) /, '')
      return f(L, 'visitsNoneWho', { who }) + (other ? ' ' + f(L, 'visitWho', { date: T.dayToday[L], time: other.time, who: `${relWord(other.with.relation, L)} ${other.with.name}` }) : '')
    }
    if (!e) return f(L, 'visitsNone')
    if (e.with) return f(L, 'visitWho', { date: e.is_today ? T.dayToday[L] : e.date, time: e.time, who: `${relWord(e.with.relation, L)} ${e.with.name}` })
    return f(L, 'visit', { when: `${e.date} ${e.time}`, title: e.title })
  }
  if (has(t, /уже|отмечал|пил[аи]?\b|ел[аи]? |принимал|did i|have i|already|ба\?|ішті(м|к) бе|жедім бе|завтрак|обед|ужин|breakfast|lunch|dinner|лекарств|таблет|pill|вод[уы]|water/)) {
    const r = await runTool('get_task_status', { query: t }, ctx)
    const m = r.matches?.[0]
    if (!m) return f(L, 'noInfo')
    if (m.status === 'done' || m.status === 'caregiver_confirmed') return f(L, 'done', { title: m.title })
    if (m.status === 'missed') return f(L, 'unknownStatus', { title: m.title })
    await runTool('request_task_confirmation', { occurrence_id: m.occurrence_id }, ctx)
    return f(L, 'notYet', { title: m.title })
  }
  if (has(t, /дела|запланир|расписан|plan|schedule|to do|todo|істер|жоспар|не істеймін/)) {
    const tomorrow = /завтра|tomorrow|ертең/.test(t)
    const r = await runTool('get_schedule', { date: tomorrow ? 'tomorrow' : 'today' }, ctx)
    const day = T[tomorrow ? 'dayTomorrow' : 'dayToday'][L]
    const items = [...r.visits_and_appointments.map((v: any) => `${v.time} ${v.title}`), ...r.activities.map((a: any) => `${a.time} ${a.title}`)]
    return items.length ? f(L, 'planned', { day, list: items.slice(0, 5).join(', ') }) : f(L, 'nothingPlanned', { day })
  }
  if (has(t, /семь|family|отбасы|близки|жақындар|кто мои/)) {
    const r = await runTool('list_family', {}, ctx)
    if (!r.people.length) return f(L, 'noInfo')
    return f(L, 'family', { list: r.people.map((p: any) => `${p.name} (${relWord(p.relation, L)})`).join(', ') })
  }
  if (has(t, /помнишь|вспомн|remember when|memory|естелік|есіңде/)) {
    const r = await runTool('search_memories', { query: t }, ctx)
    const m = r.memories?.[0]
    return m ? f(L, 'memory', { title: m.title, when: m.when || '', desc: m.description || '' }) : f(L, 'noInfo')
  }
  // Specific attributes we never store (birthday, address, car, salary…) → honest "no information".
  if (has(t, /день рождени|birthday|туған күн|адрес|address|мекенжай|номер машин|машин|car\b|зарплат|salary|пароль|password|где живет|where does .* live|қайда тұрады/)) return f(L, 'noInfo')
  // "Кто такая Алина?" / "who is ..." / relation words
  const r = await runTool('get_family_member', { query: text }, ctx)
  if (r.found) {
    const p = r.people[0]
    return f(L, 'member', { name: p.name, rel: relWord(p.relation, L), relFull: RELATION[p.relation]?.en || p.relation, desc: p.description || '', imp: p.important_info || '' })
  }
  if (has(t, /привет|здравств|hello|hi\b|сәлем|салем/)) return f(L, 'greet')
  return f(L, 'noInfo')
}
