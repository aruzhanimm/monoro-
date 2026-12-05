// Server-side strings (push notifications, summaries, fallback assistant). Client has its own dictionaries.
export type Lang = 'kk' | 'ru' | 'en'
export const LANGS: Lang[] = ['kk', 'ru', 'en']
export const asLang = (l: unknown): Lang => (LANGS.includes(l as Lang) ? (l as Lang) : 'ru')

const S = {
  reminder_title: { ru: 'Время для запланированного дела', en: 'Time for your planned activity', kk: 'Жоспарланған іс уақыты келді' },
  reminder_body: { ru: '{address}, пришло время: {title}', en: '{address}, it is time: {title}', kk: '{address}, уақыты келді: {title}' },
  reminder_repeat: { ru: 'Мягко напоминаю ещё раз: {title}', en: 'A gentle reminder again: {title}', kk: 'Тағы бір рет еске саламын: {title}' },
  med_note: {
    ru: 'Если не уверены, принимали ли лекарство, не принимайте повторно — уточните у близких.',
    en: "If you're not sure whether you already took it, don't take another dose — check with family first.",
    kk: 'Дәрі ішкеніңізге сенімсіз болсаңыз, қайта ішпеңіз — алдымен жақындарыңыздан сұраңыз.',
  },
  escalate_title: { ru: '{name}: пока нет подтверждения', en: '{name}: not confirmed yet', kk: '{name}: әлі расталмады' },
  escalate_body: {
    ru: '«{title}» в {time} не подтверждено после {n} напоминаний. Это не значит, что дело не выполнено — пожалуйста, уточните.',
    en: '"{title}" at {time} was not confirmed after {n} reminders. That does not mean it was not done — please check in.',
    kk: '«{title}» ({time}) {n} еске салудан кейін расталмады. Бұл орындалмады дегенді білдірмейді — хабарласып көріңіз.',
  },
  help_title: { ru: '{name} просит помощи', en: '{name} is asking for help', kk: '{name} көмек сұрап тұр' },
  help_body: { ru: 'Пожалуйста, свяжитесь как можно скорее.', en: 'Please get in touch as soon as you can.', kk: 'Мүмкіндігінше тезірек хабарласыңыз.' },
  callback_title: { ru: '{name} просит перезвонить', en: '{name} asks you to call back', kk: '{name} қайта қоңырау шалуды сұрайды' },
  message_title: { ru: 'Сообщение от {name}', en: 'Message from {name}', kk: '{name} хабарламасы' },
  event_new_title: { ru: 'Запланирована встреча', en: 'A visit is planned', kk: 'Кездесу жоспарланды' },
  event_changed_title: { ru: 'Встреча изменена', en: 'A visit was updated', kk: 'Кездесу өзгертілді' },
  event_visit: { ru: '{when} к вам придёт {who}.', en: '{who} will visit you {when}.', kk: '{when} сізге {who} келеді.' },
  event_generic: { ru: '{when}: {title}.', en: '{when}: {title}.', kk: '{when}: {title}.' },
  event_soon_title: { ru: 'Скоро встреча', en: 'Visit coming up soon', kk: 'Кездесу жақында' },
  manual_title: { ru: 'Напоминание от {name}', en: 'Reminder from {name}', kk: '{name} еске салады' },
  task_done: { ru: '{name} подтвердил(а): {title}', en: '{name} confirmed: {title}', kk: '{name} растады: {title}' },
  task_help: { ru: '{name}: нужна помощь — «{title}»', en: '{name} needs help with "{title}"', kk: '{name}: көмек керек — «{title}»' },
  device_title: { ru: 'Сигнал устройства: {device}', en: 'Device signal: {device}', kk: 'Құрылғы сигналы: {device}' },
  demo_prefix: { ru: '[ДЕМО] ', en: '[DEMO] ', kk: '[ДЕМО] ' },
  test_title: { ru: 'Тестовое уведомление ESIM AI', en: 'ESIM AI test notification', kk: 'ESIM AI сынақ хабарламасы' },
  test_body: { ru: 'Уведомления работают на этом устройстве.', en: 'Notifications work on this device.', kk: 'Хабарламалар осы құрылғыда жұмыс істейді.' },
  connect_title: { ru: '{name} хочет подключиться', en: '{name} wants to connect', kk: '{name} қосылғысы келеді' },
  connect_body: { ru: 'Откройте приложение, чтобы разрешить или отклонить.', en: 'Open the app to allow or decline.', kk: 'Рұқсат беру не бас тарту үшін қолданбаны ашыңыз.' },
  connect_ok: { ru: 'Доступ подтверждён', en: 'Access approved', kk: 'Рұқсат берілді' },
  today: { ru: 'сегодня', en: 'today', kk: 'бүгін' },
  tomorrow: { ru: 'завтра', en: 'tomorrow', kk: 'ертең' },
  at: { ru: 'в', en: 'at', kk: 'сағат' },
  suggestion_title: { ru: 'Предложение по настройкам', en: 'Settings suggestion', kk: 'Баптау ұсынысы' },
} satisfies Record<string, Record<Lang, string>>

export function st(lang: Lang, key: keyof typeof S, vars: Record<string, string | number> = {}) {
  let s: string = S[key][lang] || S[key].ru
  for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v))
  return s
}

/** Possessive relation phrases: "ваша дочь Айгуль" / "your daughter Aigul" / "қызыңыз Айгүл" */
export const RELATION: Record<string, Record<Lang, string>> = {
  daughter: { ru: 'ваша дочь', en: 'your daughter', kk: 'қызыңыз' },
  son: { ru: 'ваш сын', en: 'your son', kk: 'ұлыңыз' },
  granddaughter: { ru: 'ваша внучка', en: 'your granddaughter', kk: 'немереңіз' },
  grandson: { ru: 'ваш внук', en: 'your grandson', kk: 'немереңіз' },
  wife: { ru: 'ваша жена', en: 'your wife', kk: 'әйеліңіз' },
  husband: { ru: 'ваш муж', en: 'your husband', kk: 'жолдасыңыз' },
  sister: { ru: 'ваша сестра', en: 'your sister', kk: 'әпкеңіз' },
  brother: { ru: 'ваш брат', en: 'your brother', kk: 'ағаңыз' },
  daughter_in_law: { ru: 'ваша невестка', en: 'your daughter-in-law', kk: 'келініңіз' },
  son_in_law: { ru: 'ваш зять', en: 'your son-in-law', kk: 'күйеу балаңыз' },
  friend: { ru: 'ваша подруга', en: 'your friend', kk: 'құрбыңыз' },
  neighbor: { ru: 'ваша соседка', en: 'your neighbour', kk: 'көршіңіз' },
  caregiver: { ru: 'ваша помощница', en: 'your carer', kk: 'көмекшіңіз' },
  doctor: { ru: 'ваш врач', en: 'your doctor', kk: 'дәрігеріңіз' },
  other: { ru: '', en: '', kk: '' },
}
export function relPhrase(rel: string, name: string, lang: Lang) {
  const r = RELATION[rel]?.[lang]
  if (!r) return name
  return lang === 'kk' ? `${r} ${name}` : `${r} ${name}`
}

export function fmtTime(ts: number, tz: string, lang: Lang) {
  return new Intl.DateTimeFormat(lang === 'kk' ? 'kk-KZ' : lang === 'ru' ? 'ru-RU' : 'en-GB', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ts))
}
export function fmtDate(ts: number, tz: string, lang: Lang) {
  return new Intl.DateTimeFormat(lang === 'kk' ? 'kk-KZ' : lang === 'ru' ? 'ru-RU' : 'en-GB', {
    timeZone: tz,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date(ts))
}
