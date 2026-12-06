/**
 * Demo household — FICTIONAL people and data only. Clearly flagged (users.is_demo = 1) and
 * runs on compressed reminder timing so the full escalation chain can be shown in minutes.
 */
import { one, run, id, now, tx, all } from '../db.ts'
import { hashPassword } from '../auth.ts'
import { savePrefs } from '../prefs.ts'
import { localDate, addDays, zonedToUtc, isValidTz } from '../time.ts'
import { DEFAULT_PERMS } from '../access.ts'
import type { Lang } from '../i18n.ts'

export const DEMO = {
  person: { email: 'demo.person@esim.ai', password: 'demo1234' },
  caregiver: { email: 'demo.family@esim.ai', password: 'demo1234' },
}

type L3 = Record<Lang, string>
const translations = new Map<string, L3>()
function L(ru: string, en: string, kk: string): L3 {
  const localized = { ru, en, kk }
  for (const text of Object.values(localized)) if (text) translations.set(text, localized)
  return localized
}

export function demoText(text: string, lang: Lang): string {
  return translations.get(text)?.[lang] ?? text
}

/** Seed fixtures are available in all three languages, including in an existing demo database. */
export function localizeDemoData<T>(value: T, lang: Lang): T {
  if (typeof value === 'string') return demoText(value, lang) as T
  if (Array.isArray(value)) return value.map((item) => localizeDemoData(item, lang)) as T
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, localizeDemoData(item, lang)])) as T
  }
  return value
}

const legacyAvatar = (options: Record<string, string | number | boolean>) => `illu:avatar:${JSON.stringify(options)}`
const demoPhoto = (name: string) => `/assets/demo-family/${name}.webp`

export const DEMO_REMINDER = {
  title: L('Посмотреть фото с Иссык-Куля', 'Look at the Issyk-Kul photo', 'Ыстықкөлдегі суретті қарау'),
  description: L('Откройте семейный снимок у озера.', 'Look at the family photo by the lake.', 'Көл жағасындағы отбасылық суретті қараңыз.'),
  photo: demoPhoto('lake'),
}

const BIBIGUL = {
  photo: demoPhoto('bibigul'),
  legacyPhoto: legacyAvatar({ g: 'f', age: 'senior', skin: 1, hair: 'scarf', hairColor: '#8a7a6e', bg: 'mint', glasses: true }),
}

const PEOPLE = [
  {
    key: 'aigul', name: L('Айгуль', 'Aigul', 'Айгүл'), relation: 'daughter', phone: '+70000000001',
    photo: demoPhoto('aigul'),
    legacyPhoto: legacyAvatar({ g: 'f', age: 'adult', skin: 2, hair: 'long', hairColor: '#2b1d16', bg: 'peach', earrings: true }),
    description: L('Ваша дочь. Работает учителем в школе. Часто приходит к вам по субботам.', 'Your daughter. She works as a school teacher and often visits you on Saturdays.', 'Қызыңыз. Мектепте мұғалім болып істейді. Сенбі күндері жиі келеді.'),
    important: L('Живёт в 15 минутах от вас. Звоните ей в любое время.', 'Lives 15 minutes away. You can call her any time.', 'Сізден 15 минуттық жерде тұрады. Кез келген уақытта қоңырау шалыңыз.'),
    voiceNote: L('Мама, я тебя очень люблю. Скоро приду, принесу твои любимые баурсаки.', 'Mum, I love you very much. I will come soon and bring your favourite baursaks.', 'Апа, сізді қатты жақсы көремін. Жақында келемін, сүйікті бауырсағыңызды әкелемін.'),
  },
  {
    key: 'erlan', name: L('Ерлан', 'Erlan', 'Ерлан'), relation: 'son', phone: '+70000000002',
    photo: demoPhoto('erlan'),
    legacyPhoto: legacyAvatar({ g: 'm', age: 'adult', skin: 2, hair: 'short', hairColor: '#1d1410', bg: 'sky', beard: true }),
    description: L('Ваш сын. Инженер, живёт в Астане. Звонит вам по воскресеньям вечером.', 'Your son. An engineer who lives in Astana. He calls you on Sunday evenings.', 'Ұлыңыз. Инженер, Астанада тұрады. Жексенбі кеші қоңырау шалады.'),
    important: L('Можно звонить вечером после 18:00.', 'Best to call in the evening after 6 pm.', 'Кешкі 18:00-ден кейін қоңырау шалған дұрыс.'),
  },
  {
    key: 'alina', name: L('Алина', 'Alina', 'Алина'), relation: 'granddaughter', phone: '+70000000003',
    photo: demoPhoto('alina'),
    legacyPhoto: legacyAvatar({ g: 'f', age: 'young', skin: 1, hair: 'pony', hairColor: '#4a2e1f', bg: 'lavender' }),
    description: L('Ваша внучка, дочь Айгуль. Учится в университете на дизайнера.', 'Your granddaughter, Aigul’s daughter. She studies design at university.', 'Немереңіз, Айгүлдің қызы. Университетте дизайнер мамандығында оқиды.'),
    important: L('Любит, когда вы рассказываете истории о молодости.', 'She loves hearing your stories about when you were young.', 'Жастық шағыңыз туралы әңгімелерді тыңдағанды жақсы көреді.'),
  },
  {
    key: 'timur', name: L('Тимур', 'Timur', 'Тимур'), relation: 'grandson', phone: null,
    photo: demoPhoto('timur'),
    legacyPhoto: legacyAvatar({ g: 'm', age: 'child', skin: 2, hair: 'short', hairColor: '#2b1d16', bg: 'mint' }),
    description: L('Ваш внук, сын Ерлана. Ему 10 лет, он играет в футбол.', 'Your grandson, Erlan’s son. He is 10 and plays football.', 'Немереңіз, Ерланның ұлы. 10 жаста, футбол ойнайды.'),
    important: L('', '', ''),
  },
  {
    key: 'sara', name: L('Сара', 'Sara', 'Сара'), relation: 'neighbor', phone: '+70000000005',
    photo: demoPhoto('sara'),
    legacyPhoto: legacyAvatar({ g: 'f', age: 'senior', skin: 3, hair: 'scarf', hairColor: '#7a6a5e', bg: 'sun', glasses: true }),
    description: L('Ваша соседка из квартиры 12. Вы дружите много лет.', 'Your neighbour from flat 12. You have been friends for many years.', 'Көршіңіз, 12-пәтерде тұрады. Көп жылдан бері доссыздар.'),
    important: L('У Сары есть запасной ключ от вашей квартиры.', 'Sara has a spare key to your flat.', 'Сарада пәтеріңіздің қосалқы кілті бар.'),
  },
]

const MEMORIES = [
  { title: L('Наша свадьба', 'Our wedding', 'Біздің үйлену тойымыз'), when: L('Лето 1978, Алматы', 'Summer 1978, Almaty', '1978 жылдың жазы, Алматы'), sort: '1978-07-01', scene: 'wedding', people: [], desc: L('Большой той в доме родителей. Играла домбра, пели всю ночь.', 'A big celebration at your parents’ house. There was dombra music and singing all night.', 'Ата-анаңыздың үйіндегі үлкен той. Домбыра ойналып, түні бойы ән айтылды.') },
  { title: L('Поездка на Иссык-Куль', 'Trip to Issyk-Kul', 'Ыстықкөлге саяхат'), when: L('Август 1995', 'August 1995', '1995 жылдың тамызы'), sort: '1995-08-10', scene: 'lake', people: ['aigul', 'erlan'], desc: L('Вся семья жила в палатках у озера. Ерлан впервые поймал рыбу.', 'The whole family camped by the lake. Erlan caught his first fish.', 'Бүкіл отбасы көл жағасында шатырда тұрды. Ерлан алғаш рет балық ұстады.') },
  { title: L('Айгуль окончила университет', 'Aigul’s graduation', 'Айгүл университетті бітірді'), when: L('Июнь 2002', 'June 2002', '2002 жылдың маусымы'), sort: '2002-06-20', scene: 'graduation', photoName: 'aigul-graduation', people: ['aigul'], desc: L('Айгуль получила красный диплом педагога. Вы испекли торт «Наполеон».', 'Aigul graduated with honours as a teacher. You baked a Napoleon cake.', 'Айгүл педагог дипломын үздік бітірді. Сіз «Наполеон» торт пісірдіңіз.') },
  { title: L('Родилась Алина', 'Alina was born', 'Алина дүниеге келді'), when: L('Весна 2005', 'Spring 2005', '2005 жылдың көктемі'), sort: '2005-04-02', scene: 'baby', people: ['alina', 'aigul'], desc: L('Первая внучка. Вы связали ей жёлтое одеяльце.', 'Your first grandchild. You knitted her a little yellow blanket.', 'Алғашқы немереңіз. Сіз оған сары көрпеше тоқыдыңыз.') },
  { title: L('Наурыз всей семьёй', 'Nauryz with the whole family', 'Бүкіл отбасымен Наурыз'), when: L('Март 2025', 'March 2025', '2025 жылдың наурызы'), sort: '2025-03-22', scene: 'dastarkhan', people: ['aigul', 'erlan', 'alina', 'timur'], desc: L('Готовили наурыз-коже по вашему рецепту. Тимур помогал накрывать дастархан.', 'You made nauryz-kozhe from your recipe. Timur helped set the dastarkhan.', 'Сіздің рецептіңізбен наурыз көже жасадық. Тимур дастархан жаюға көмектесті.') },
]

const TASKS = [
  { title: L('Завтрак', 'Breakfast', 'Таңғы ас'), cat: 'meal', time: '08:00', desc: L('Каша и чай с молоком', 'Porridge and tea with milk', 'Ботқа және сүтті шай') },
  { title: L('Утренние таблетки', 'Morning tablets', 'Таңғы дәрі'), cat: 'medication', time: '08:30', desc: L('Белая коробочка на кухне, отделение «Утро»', 'White pill box in the kitchen, “Morning” section', 'Ас үйдегі ақ қорап, «Таң» бөлімі'), priority: 'high' },
  { title: L('Стакан воды', 'A glass of water', 'Бір стақан су'), cat: 'water', time: '11:00', desc: L('', '', '') },
  { title: L('Обед', 'Lunch', 'Түскі ас'), cat: 'meal', time: '13:00', desc: L('Суп в холодильнике, разогреть в микроволновке', 'Soup in the fridge — warm it up in the microwave', 'Тоңазытқыштағы сорпа — микротолқынды пеште жылыту') },
  { title: L('Прогулка во дворе', 'Walk in the yard', 'Аулада серуендеу'), cat: 'walk', time: '16:00', desc: L('20 минут, надеть удобную обувь', '20 minutes, wear comfortable shoes', '20 минут, ыңғайлы аяқ киім киіңіз'), routine: 'walk' },
  { title: L('Ужин', 'Dinner', 'Кешкі ас'), cat: 'meal', time: '19:00', desc: L('', '', '') },
  { title: L('Вечерние таблетки', 'Evening tablets', 'Кешкі дәрі'), cat: 'medication', time: '20:30', desc: L('Отделение «Вечер»', '“Evening” section', '«Кеш» бөлімі'), priority: 'high' },
]

const ROUTINES = [
  {
    key: 'walk', icon: 'footprints', title: L('Собираемся на прогулку', 'Getting ready for a walk', 'Серуенге дайындаламыз'),
    steps: [L('Наденьте удобную обувь', 'Put on comfortable shoes', 'Ыңғайлы аяқ киім киіңіз'), L('Возьмите куртку с вешалки', 'Take your jacket from the hanger', 'Ілгіштен күртеңізді алыңыз'), L('Возьмите ключи — они на крючке у двери', 'Take your keys — they hang by the door', 'Кілтті алыңыз — есік жанындағы ілгіште'), L('Возьмите телефон', 'Take your phone', 'Телефоныңызды алыңыз'), L('Закройте дверь на ключ', 'Lock the door', 'Есікті кілтпен жабыңыз')],
    photos: { 2: '/assets/demo-family/keys-door.webp' } as Record<number, string>,
  },
  {
    key: 'morning', icon: 'sun', title: L('Утренний распорядок', 'Morning routine', 'Таңғы тәртіп'),
    steps: [L('Умойтесь и почистите зубы', 'Wash your face and brush your teeth', 'Бетіңізді жуып, тісіңізді тазалаңыз'), L('Оденьтесь — одежда лежит на стуле', 'Get dressed — clothes are on the chair', 'Киініңіз — киім орындықта'), L('Застелите кровать', 'Make the bed', 'Төсекті жинаңыз'), L('Идём завтракать', 'Time for breakfast', 'Таңғы асқа барайық')],
  },
  {
    key: 'evening', icon: 'moon', title: L('Вечерний распорядок', 'Evening routine', 'Кешкі тәртіп'),
    steps: [L('Задёрните шторы', 'Close the curtains', 'Перделерді жабыңыз'), L('Проверьте, что дверь закрыта', 'Check the front door is locked', 'Есіктің жабық екенін тексеріңіз'), L('Поставьте телефон на зарядку', 'Put your phone on charge', 'Телефонды зарядқа қойыңыз'), L('Переоденьтесь ко сну', 'Change into your night clothes', 'Ұйқы киіміңізді киіңіз')],
  },
]

const DEVICES = [
  { kind: 'motion', name: L('Датчик движения', 'Motion sensor', 'Қозғалыс датчигі'), room: L('Коридор', 'Hallway', 'Дәліз') },
  { kind: 'door', name: L('Датчик двери', 'Door sensor', 'Есік датчигі'), room: L('Входная дверь', 'Front door', 'Кіреберіс есік') },
  { kind: 'watch', name: L('Умные часы', 'Smart watch', 'Ақылды сағат'), room: null },
  { kind: 'help_button', name: L('Кнопка помощи', 'Help button', 'Көмек түймесі'), room: L('Спальня', 'Bedroom', 'Жатын бөлме') },
  { kind: 'smart_plug', name: L('Розетка чайника', 'Kettle plug', 'Шәйнек розеткасы'), room: L('Кухня', 'Kitchen', 'Ас үй') },
]

function upsertUser(email: string, role: 'person' | 'caregiver', name: string, lang: Lang, tz: string, relation: string | null, phone: string | null, address: string) {
  const ex = one<any>('SELECT id FROM users WHERE email = ?', email)
  if (ex) run('DELETE FROM users WHERE id = ?', ex.id)
  const uid = id()
  run(
    'INSERT INTO users (id, email, password_hash, role, name, phone, relation, language, timezone, is_demo, created_at) VALUES (?,?,?,?,?,?,?,?,?,1,?)',
    uid, email, hashPassword(DEMO.person.password), role, name, phone, relation, lang, tz, now() - 30 * 86400e3,
  )
  run('INSERT INTO user_profiles (user_id, preferred_address, onboarding_done, adaptive_consent) VALUES (?,?,1,1)', uid, address)
  return uid
}

const COPY = {
  about: L('Много лет работала врачом-педиатром в Алматы. Любит чай с молоком.', 'Worked for many years as a children’s doctor in Almaty. Loves tea with milk.', 'Көп жыл Алматыда балалар дәрігері болып істеген. Сүтті шайды жақсы көреді.'),
  tea: L('Пьёт чай с молоком утром', 'Drinks tea with milk in the morning', 'Таңертең сүтті шай ішеді'),
  walk: L('Гуляет после обеда', 'Walks after lunch', 'Түстен кейін серуендейді'),
  news: L('Смотрит новости в 20:00', 'Watches the news at 8 pm', '20:00-де жаңалық көреді'),
  knitting: L('Вязание', 'Knitting', 'Тоқу'),
  songs: L('Казахские песни', 'Kazakh songs', 'Қазақ әндері'),
  plants: L('Комнатные цветы', 'House plants', 'Бөлме гүлдері'),
  aigulVisit: L('Айгуль придёт в гости', 'Aigul is coming to visit', 'Айгүл қонаққа келеді'),
  teaVisit: L('Принесу баурсаки, попьём чай вместе.', 'I will bring baursaks and we will have tea together.', 'Бауырсақ әкелемін, бірге шай ішеміз.'),
  home: L('Дома', 'At home', 'Үйде'),
  doctorVisit: L('Плановый визит к терапевту', 'Routine visit to the GP', 'Терапевтке жоспарлы бару'),
  pickup: L('Айгуль заедет за вами в 11:30.', 'Aigul will pick you up at 11:30.', 'Айгүл сізді 11:30-да алып кетеді.'),
  clinic: L('Поликлиника №5', 'Clinic No. 5', '№5 емхана'),
  videoCall: L('Видеозвонок с Ерланом и Тимуром', 'Video call with Erlan and Timur', 'Ерлан және Тимурмен бейнеқоңырау'),
  alinaVisit: L('Алина приедет на выходные', 'Alina comes for the weekend', 'Алина демалысқа келеді'),
  stories: L('Хочет послушать истории про Иссык-Куль.', 'She wants to hear stories about Issyk-Kul.', 'Ыстықкөл туралы әңгіме тыңдағысы келеді.'),
  noteTitle: L('Сообщение от Айгуль', 'Message from Aigul', 'Айгүлден хабарлама'),
  noteBody: L('Мама, доброе утро! Вечером приду, попьём чай. Целую!', 'Good morning, Mum! I’ll come over this evening for tea. Love you!', 'Апа, қайырлы таң! Кешке келемін, шай ішеміз. Сүйемін!'),
  personName: L('Бибигуль Ахметова', 'Bibigul Akhmetova', 'Бибігүл Ахметова'),
  address: L('Бибигуль апа', 'Bibigul', 'Бибігүл апа'),
}

export function seedDemo(lang: Lang = 'ru', timezone = 'Asia/Almaty') {
  const tz = isValidTz(timezone) ? timezone : 'Asia/Almaty'
  return tx(() => {
    const personName = COPY.personName[lang]
    const address = COPY.address[lang]
    const pid = upsertUser(DEMO.person.email, 'person', personName, lang, tz, null, '+70000000000', address)
    run('UPDATE users SET photo = ? WHERE id = ?', BIBIGUL.photo, pid)
    run(
      'UPDATE user_profiles SET about = ?, habits = ?, hobbies = ?, trusted_contact_name = ?, trusted_contact_phone = ?, birth_date = ? WHERE user_id = ?',
      COPY.about[lang],
      JSON.stringify([COPY.tea[lang], COPY.walk[lang], COPY.news[lang]]),
      JSON.stringify([COPY.knitting[lang], COPY.songs[lang], COPY.plants[lang]]),
      PEOPLE[0].name[lang], PEOPLE[0].phone, '1952-03-14', pid,
    )
    savePrefs(pid, { mode: 'independent', theme: 'lavender', textScale: 1.15, adaptiveConsent: true, companion: 'aya', mascotColor: 'mint', mascotAccessory: 'scarf' }, pid)

    const cid = upsertUser(DEMO.caregiver.email, 'caregiver', PEOPLE[0].name[lang], lang, tz, 'daughter', PEOPLE[0].phone, PEOPLE[0].name[lang])
    run('UPDATE users SET photo = ? WHERE id = ?', PEOPLE[0].photo, cid)
    savePrefs(cid, {}, cid)
    run(
      "INSERT INTO caregiver_connections (id, person_id, caregiver_id, relation, status, permissions, created_at, approved_at) VALUES (?,?,?,?, 'active', ?, ?, ?)",
      id(), pid, cid, 'daughter', JSON.stringify(DEFAULT_PERMS), now() - 29 * 86400e3, now() - 29 * 86400e3,
    )

    const mem: Record<string, string> = {}
    PEOPLE.forEach((p, i) => {
      const mid = id()
      mem[p.key] = mid
      run(
        'INSERT INTO family_members (id, person_id, name, relation, description, important_info, phone, photo, voice_note, linked_user_id, sort, created_by, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
        mid, pid, p.name[lang], p.relation, p.description[lang], p.important[lang] || null, p.phone, p.photo, (p as any).voiceNote?.[lang] || null, p.key === 'aigul' ? cid : null, i, cid, now(),
      )
    })
    for (const m of MEMORIES)
      run(
        'INSERT INTO memories (id, person_id, title, description, date_label, date_sort, photo, participants, confirmed, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,1,?,?)',
        id(), pid, m.title[lang], m.desc[lang], m.when[lang], m.sort, demoPhoto(m.photoName ?? m.scene), JSON.stringify(m.people.map((k) => mem[k])), cid, now() - 20 * 86400e3,
      )

    const routineIds: Record<string, string> = {}
    for (const r of ROUTINES) {
      const rid = id()
      routineIds[r.key] = rid
      run('INSERT INTO guided_routines (id, person_id, title, icon, created_by, created_at) VALUES (?,?,?,?,?,?)', rid, pid, r.title[lang], r.icon, cid, now())
      r.steps.forEach((s, i) => run('INSERT INTO routine_steps (id, routine_id, idx, text, photo) VALUES (?,?,?,?,?)', id(), rid, i, s[lang], ('photos' in r ? r.photos?.[i] : null) ?? null))
    }

    // Tasks start 7 days ago so the history charts have data.
    const today = localDate(now(), tz)
    const created = now() - 8 * 86400e3
    const taskIds: { id: string; t: (typeof TASKS)[number] }[] = []
    for (const t of TASKS) {
      const tid = id()
      taskIds.push({ id: tid, t })
      run(
        `INSERT INTO tasks (id, person_id, title, description, category, priority, time, start_date, recurrence, weekdays, voice_reminder, escalate, routine_id, active, created_by, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?, 'daily', '[]', 1, 1, ?, 1, ?, ?, ?)`,
        tid, pid, t.title[lang], t.desc[lang] || null, t.cat, (t as any).priority || 'normal', t.time, addDays(today, -7), (t as any).routine ? routineIds[(t as any).routine] : null, cid, created, created,
      )
    }
    // Deterministic history for the last 6 days (fictional).
    const pattern = ['done', 'done', 'done', 'done', 'missed', 'done', 'caregiver_confirmed', 'done', 'needs_help', 'done', 'done']
    let k = 0
    for (let d = -6; d <= 0; d++) {
      const date = addDays(today, d)
      for (const { id: tid, t } of taskIds) {
        const ts = zonedToUtc(date, t.time, tz)
        if (d === 0 && ts > now() - 20 * 60000) continue // today's future (and very recent) items are left to the live engine
        const status = d === 0 ? (t.cat === 'water' ? 'missed' : 'done') : pattern[k++ % pattern.length]
        const snoozes = (k % 4 === 0 ? 1 : 0)
        run(
          `INSERT INTO task_occurrences (id, task_id, person_id, scheduled_at, local_date, status, attempts, snoozes, confirmed_at, confirmed_by, confirm_source, escalated_at, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          id(), tid, pid, ts, date, status, status === 'missed' ? 2 : 1 + snoozes, snoozes,
          ['done', 'caregiver_confirmed'].includes(status) ? ts + 6 * 60000 : null,
          status === 'done' ? pid : status === 'caregiver_confirmed' ? cid : null,
          status === 'done' ? 'app' : status === 'caregiver_confirmed' ? 'caregiver' : null,
          status === 'missed' ? ts + 25 * 60000 : null, ts,
        )
      }
    }

    // Events: today's visit by Aigul (18:00, or ~2h from now if it's already late).
    const visitTs = (() => {
      const six = zonedToUtc(today, '18:00', tz)
      if (six > now() + 30 * 60000) return six
      return Math.ceil((now() + 2 * 3600e3) / (15 * 60000)) * 15 * 60000
    })()
    const ev = (title: L3, kind: string, ts: number, host: string | null, desc: L3 | null, location: L3 | null, status = 'planned') =>
      run(
        'INSERT INTO scheduled_events (id, person_id, title, description, kind, starts_at, location, participants, host_member_id, status, remind_before_min, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        id(), pid, title[lang], desc?.[lang] || null, kind, ts, location?.[lang] || null, JSON.stringify(host ? [mem[host]] : []), host ? mem[host] : null, status, 60, cid, now(), now(),
      )
    ev(COPY.aigulVisit, 'visit', visitTs, 'aigul', COPY.teaVisit, COPY.home, 'confirmed')
    ev(COPY.doctorVisit, 'doctor', zonedToUtc(addDays(today, 1), '12:00', tz), 'aigul', COPY.pickup, COPY.clinic)
    ev(COPY.videoCall, 'call', zonedToUtc(addDays(today, 2), '19:00', tz), 'erlan', null, null)
    ev(COPY.alinaVisit, 'visit', zonedToUtc(addDays(today, 4), '11:00', tz), 'alina', COPY.stories, null)

    // Simulated smart-home devices + a few simulated events (flagged simulated=1).
    const devIds: string[] = []
    for (const d of DEVICES) {
      const did = id()
      devIds.push(did)
      run(
        "INSERT INTO devices (id, person_id, kind, name, room, integration, status, notify, simulated, last_event_at, created_at) VALUES (?,?,?,?,?, 'demo', 'simulated', 1, 1, ?, ?)",
        did, pid, d.kind, d.name[lang], d.room?.[lang] || null, now() - 40 * 60000, now() - 10 * 86400e3,
      )
    }
    const sim = (dev: number, type: string, sev: string, ago: number) =>
      run("INSERT INTO device_events (id, device_id, person_id, type, severity, payload, simulated, created_at) VALUES (?,?,?,?,?, '{\"source\":\"seed\"}', 1, ?)", id(), devIds[dev], pid, type, sev, now() - ago)
    sim(0, 'motion_detected', 'info', 40 * 60000)
    sim(1, 'door_opened', 'info', 3 * 3600e3)
    sim(2, 'watch_steps', 'info', 2 * 3600e3)
    sim(4, 'plug_on', 'info', 5 * 3600e3)

    // A family note + some interaction signals (for the Adaptive Support Engine demo).
    run(
      "INSERT INTO notifications (id, user_id, person_id, type, title, body, data, created_at) VALUES (?,?,?,'family_note',?,?,?,?)",
      id(), pid, pid, COPY.noteTitle[lang],
      COPY.noteBody[lang],
      JSON.stringify({ fromName: PEOPLE[0].name[lang], memberId: mem.aigul, senderPhoto: PEOPLE[0].photo }), now() - 2 * 3600e3,
    )
    for (let i = 0; i < 6; i++) run("INSERT INTO activity_logs (id, person_id, actor_id, type, data, created_at) VALUES (?,?,?, 'signal_replay_audio', '{}', ?)", id(), pid, pid, now() - i * 3600e3)
    run("INSERT INTO activity_logs (id, person_id, actor_id, type, data, created_at) VALUES (?,?,?, 'caregiver_connected', '{}', ?)", id(), pid, pid, now() - 29 * 86400e3)
    return { personId: pid, caregiverId: cid }
  })
}

/** Replace the original demo illustrations in place, preserving any uploaded photos. */
export function upgradeDemoPhotos() {
  const person = one<{ id: string }>('SELECT id FROM users WHERE email = ? AND is_demo = 1', DEMO.person.email)
  if (!person) return

  const aigul = PEOPLE[0]
  tx(() => {
    run('UPDATE users SET photo = ? WHERE id = ? AND photo = ?', BIBIGUL.photo, person.id, BIBIGUL.legacyPhoto)
    run('UPDATE users SET photo = ? WHERE email = ? AND is_demo = 1 AND photo = ?', aigul.photo, DEMO.caregiver.email, aigul.legacyPhoto)
    for (const member of PEOPLE) {
      run('UPDATE family_members SET photo = ? WHERE person_id = ? AND photo = ?', member.photo, person.id, member.legacyPhoto)
    }
    for (const memory of MEMORIES) {
      const illustration = `illu:scene:${memory.scene}`
      const previousPhoto = memory.photoName ? demoPhoto(memory.scene) : illustration
      run(
        'UPDATE memories SET photo = ? WHERE person_id = ? AND photo IN (?, ?)',
        demoPhoto(memory.photoName ?? memory.scene), person.id, illustration, previousPhoto,
      )
    }
    run(
      `UPDATE notifications SET data = json_set(data, '$.senderPhoto', ?)
       WHERE person_id = ? AND type = 'family_note'
         AND CASE WHEN json_valid(data) THEN json_extract(data, '$.senderPhoto') END = ?`,
      aigul.photo, person.id, aigul.legacyPhoto,
    )
  })
}

export function demoIds() {
  const p = one<any>('SELECT id FROM users WHERE email = ?', DEMO.person.email)
  const c = one<any>('SELECT id FROM users WHERE email = ?', DEMO.caregiver.email)
  return p && c ? { personId: p.id as string, caregiverId: c.id as string } : null
}
export { all }
