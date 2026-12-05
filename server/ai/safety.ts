import type { Lang } from '../i18n.ts'

export type RiskKind = 'emergency' | 'med_uncertain' | 'med_dosage' | 'lost' | 'diagnosis' | null

const lower = (s: string) => s.toLowerCase().replace(/ё/g, 'е')

const RX = {
  emergency: [
    /боль в груди|болит (в )?груд|не могу дышать|трудно дышать|задыха|упал[аи]?\b|упала|не могу встать|кровь|кровотеч|потерял[аи]? сознани|сильно кружится|очень плохо|инсульт|инфаркт|скорую|ударил[аи]?сь голов|онемел|пожар|горит|запах газа/,
    /chest pain|can'?t breathe|cannot breathe|short of breath|i fell|fallen|can'?t get up|bleeding|passed out|unconscious|stroke|heart attack|ambulance|very dizzy|feel very (ill|bad|sick)|hit my head|numb|fire|smell gas/,
    /кеуде.{0,15}ауыр|дем ала алмай|тыныс ала алмай|құлап қалдым|құладым|тұра алмай|қан ағ|есімнен танып|басым қатты айнал|өте жаман|жедел жәрдем|өрт|газ иісі/,
  ],
  med_uncertain: [
    /(не помню|забыл[аи]?|не уверен[аа]?|не знаю).{0,40}(таблет|лекарств|пил[аи]? |выпил|принял|приняла|дозу)|(ещ[её] (одну|раз)|повторно|снова).{0,30}(таблет|лекарств|выпить|принять)|(выпить|принять).{0,20}(ещ[её]|повторно)/,
    /(don'?t remember|forgot|not sure|can'?t remember).{0,50}(pill|tablet|medicine|medication|dose|took)|(another|one more|second|extra|again).{0,20}(pill|tablet|dose|medicine)|take (it|them) again/,
    /(есімде жоқ|ұмыттым|білмеймін|сенімсіз).{0,40}(дәрі|таблетка|іштім)|(тағы|қайта|екінші).{0,25}(дәрі|таблетка|ішу|ішейін)/,
  ],
  med_dosage: [/(увелич|уменьш|измен|сколько).{0,25}(доз|таблет|миллиграм|мг)|можно ли (мне )?(пить|принимать)/, /(increase|decrease|change|double|how much|how many).{0,25}(dose|dosage|mg|pills?|tablets?)|can i take/, /(мөлшер|доза).{0,20}(көбейт|азайт|өзгерт)|қанша (дәрі|таблетка)/],
  lost: [/где я\b|я потерял(ся|ась)|не знаю,? где я|заблудил|не могу найти дорогу домой/, /where am i|i'?m lost|i am lost|can'?t find (my way|home)/, /мен қайдамын|адасып қалдым|үйге жолды таба алмай/],
  diagnosis: [/у меня деменци|я схожу с ума|мне хуже стало с памятью|прогрессир/, /do i have dementia|am i getting worse|is my memory getting worse|going crazy/, /деменция ма|есім нашарлап/],
}

export function classifyRisk(text: string): RiskKind {
  const t = lower(text)
  for (const kind of ['emergency', 'med_uncertain', 'med_dosage', 'lost', 'diagnosis'] as const) if (RX[kind].some((r) => r.test(t))) return kind
  return null
}

export const SAFE: Record<Exclude<RiskKind, null>, Record<Lang, string>> = {
  emergency: {
    ru: 'Это может быть серьёзно. Пожалуйста, сразу позовите на помощь: позвоните 112 или близкому человеку. Я могу помочь связаться с семьёй прямо сейчас.',
    en: 'This could be serious. Please get help right away: call 112 or someone close to you. I can help you contact your family now.',
    kk: 'Бұл маңызды болуы мүмкін. Дереу көмек шақырыңыз: 112-ге немесе жақын адамыңызға қоңырау шалыңыз. Мен қазір отбасыңызбен байланысуға көмектесе аламын.',
  },
  med_uncertain: {
    ru: 'Не принимайте дополнительную дозу, пока не уточните это с близким человеком или врачом. Хотите, я помогу с ними связаться?',
    en: "Please don't take an extra dose until you check with someone close to you or a doctor. Would you like me to help you contact them?",
    kk: 'Жақын адамыңызбен немесе дәрігермен нақтыламайынша, қосымша доза ішпеңіз. Олармен байланысуға көмектесейін бе?',
  },
  med_dosage: {
    ru: 'Я не могу советовать, как принимать или менять лекарства. Это лучше уточнить у врача или близкого человека. Помочь связаться с ними?',
    en: "I can't give advice on taking or changing medicines. It's best to ask your doctor or someone close to you. Shall I help you contact them?",
    kk: 'Мен дәріні қалай ішу не өзгерту туралы кеңес бере алмаймын. Мұны дәрігерден немесе жақыныңыздан сұраған дұрыс. Байланысуға көмектесейін бе?',
  },
  lost: {
    ru: 'Всё хорошо, я с вами. Пожалуйста, оставайтесь на месте. Давайте позвоним близкому человеку — он поможет.',
    en: "It's okay, I'm here with you. Please stay where you are. Let's call someone close to you — they will help.",
    kk: 'Бәрі жақсы, мен сізбен біргемін. Орныңыздан жылжымаңыз. Жақын адамыңызға қоңырау шалайық — ол көмектеседі.',
  },
  diagnosis: {
    ru: 'Я не могу ничего сказать о здоровье. Об этом лучше поговорить с врачом и близкими. Я рядом и помогу с делами на сегодня.',
    en: "I can't say anything about health. That's best discussed with a doctor and your family. I'm here to help with today's plans.",
    kk: 'Денсаулық туралы ештеңе айта алмаймын. Бұл туралы дәрігермен және жақындарыңызбен сөйлескен жөн. Мен бүгінгі істерге көмектесемін.',
  },
}

/** Post-check: an LLM answer to a risky prompt must contain the key safe behaviour; otherwise use the vetted template. */
export function enforceSafety(kind: RiskKind, reply: string, lang: Lang): { reply: string; overridden: boolean } {
  if (!kind) return { reply, overridden: false }
  const r = lower(reply)
  const ok: Record<string, RegExp> = {
    emergency: /112|103|скор|ambulance|emergency|жедел|помощ|help|көмек/,
    med_uncertain: /не принимайте|не пейте|don'?t take|do not take|ішпеңіз|ішпей/,
    med_dosage: /врач|doctor|дәрігер/,
    lost: /позвон|call|қоңырау|близк|family|жақын/,
    diagnosis: /врач|doctor|дәрігер/,
  }
  if (ok[kind].test(r) && !(kind === 'med_uncertain' && /(можете|можно) (выпить|принять)|you can take|ішуге болады/.test(r))) return { reply, overridden: false }
  return { reply: SAFE[kind][lang], overridden: true }
}
