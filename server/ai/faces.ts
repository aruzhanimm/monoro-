/**
 * "Who is this?" for a photo: compares the person in the photo ONLY with the family cards
 * the family saved (never with anyone else). The answer is always hedged ("looks like")
 * and the matching card is shown on screen so the person can check it themselves.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { all, one } from '../db.ts'
import { config } from '../config.ts'
import { RELATION, type Lang } from '../i18n.ts'
import { geminiChat } from './gemini.ts'
import type { ToolCtx } from './tools.ts'

export const WHO_QUESTION = /(^|[^\p{L}])(кто|кім|ким|кым|who|kim|kto)(?=$|[^\p{L}])/iu

type Member = { id: string; name: string; relation: string; photo: string }

function photoDataUrl(photo: string): string | null {
  try {
    if (photo.startsWith('/assets/demo-family/')) {
      const file = [join(process.cwd(), 'public', photo), join(process.cwd(), 'dist', photo)].find(existsSync)
      return file ? `data:image/webp;base64,${readFileSync(file).toString('base64')}` : null
    }
    const f = one<{ mime: string; path: string }>('SELECT mime, path FROM files WHERE id = ?', photo)
    if (!f || !/^image\//.test(f.mime)) return null
    return `data:${f.mime};base64,${readFileSync(join(config.dataDir, 'uploads', f.path)).toString('base64')}`
  } catch {
    return null
  }
}

const POS: Record<string, Record<Lang, string>> = {
  left: { ru: 'слева', en: 'on the left', kk: 'сол жақта' },
  right: { ru: 'справа', en: 'on the right', kk: 'оң жақта' },
  center: { ru: 'в центре', en: 'in the middle', kk: 'ортада' },
}

const TEXT = {
  match: {
    ru: (n: string, r: string) => `Похоже, это ${n}${r ? `, ${r}` : ''}. Я показываю карточку, чтобы вы могли сверить.`,
    en: (n: string, r: string) => `This looks like ${n}${r ? `, ${r}` : ''}. Here is the card so you can check.`,
    kk: (n: string, r: string) => `Бұл ${n} сияқты${r ? `, ${r}` : ''}. Тексеру үшін карточкасын көрсетемін.`,
  },
  many: {
    ru: (parts: string[], others: boolean) => `Похоже, ${parts.join('; ')}.${others ? ' Остальных я не узнаю.' : ''} Показываю карточки, чтобы вы могли сверить.`,
    en: (parts: string[], others: boolean) => `It looks like ${parts.join('; ')}.${others ? ' I don’t recognise the others.' : ''} Here are the cards so you can check.`,
    kk: (parts: string[], others: boolean) => `Менің ойымша, ${parts.join('; ')}.${others ? ' Қалғандарын танымаймын.' : ''} Тексеру үшін карточкаларын көрсетемін.`,
  },
  unsure: {
    ru: 'Я не уверен, кто это. Этого человека нет среди карточек семьи, или фото нечёткое. Давайте посмотрим раздел «Семья».',
    en: 'I’m not sure who this is. They are not among your family cards, or the photo is unclear. Let’s look at your Family page.',
    kk: 'Бұл кім екенін нақты білмеймін. Отбасы карточкаларында жоқ немесе сурет анық емес. «Отбасы» бөлімін қарайық.',
  },
  busy: {
    ru: 'Сейчас не получилось сравнить фото с карточками семьи. Попробуйте ещё раз через минуту.',
    en: 'I couldn’t compare the photo with your family cards just now. Please try again in a minute.',
    kk: 'Қазір суретті отбасы карточкаларымен салыстыру мүмкін болмады. Бір минуттан кейін қайталап көріңіз.',
  },
} as const

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Returns a reply when the photo shows people, or null when there is nobody in it
 * (then the normal photo assistant answers, e.g. for objects or text).
 * Face comparison always uses Gemini: in our tests OpenAI models refused or matched strangers.
 */
export async function whoIsThis(image: string, lang: Lang, ctx: ToolCtx): Promise<string | null> {
  if (!config.geminiKey) return null
  const members = all<Member>("SELECT id, name, relation, photo FROM family_members WHERE person_id = ? AND photo IS NOT NULL AND photo != '' ORDER BY sort LIMIT 8", ctx.personId)
  const refs = members.map((m) => ({ m, url: photoDataUrl(m.photo) })).filter((r) => r.url) as { m: Member; url: string }[]

  const content: any[] = [
    {
      type: 'text',
      text:
        'You help a person with memory loss recognise relatives whose photos their family saved. The FIRST image is a new photo; it may show several people. ' +
        (refs.length ? `Then come ${refs.length} reference photos saved by their family, labelled R1..R${refs.length}, one person each. ` : 'There are no reference photos. ') +
        'For each person in the new photo (left to right), briefly compare their face with each reference (face shape, eyes, eyebrows, nose, lips, hairline; ignore clothes, glasses, background and lighting). ' +
        'The same person may look different in a new photo, and different people can look alike, so only pick a reference when the facial features clearly agree; otherwise use null. ' +
        'Then on the LAST line output JSON only: {"people": [{"position": "left"|"center"|"right"|"only", "match": "R<n>" or null, "confidence": "high"|"medium"|"low"}]} (an empty list if nobody is in the photo)',
    },
    { type: 'image_url', image_url: { url: image } },
  ]
  refs.forEach((r, i) => {
    content.push({ type: 'text', text: `R${i + 1}` })
    content.push({ type: 'image_url', image_url: { url: r.url } })
  })

  // Main model, then a backup Flash model with its own quota.
  const models = [config.geminiFaceModel, 'gemini-3.7-flash']
  const request = async () => {
    let last: any
    for (const model of models) {
      try {
        return await geminiChat({ model, messages: [{ role: 'user', content }], temperature: 0, max_tokens: 1500 } as any)
      } catch (e: any) {
        last = e
        if (e?.status !== 429 && e?.status !== 503) throw e
      }
    }
    throw last
  }
  let msg
  try {
    msg = await request()
  } catch (e: any) {
    if (e?.status !== 429) throw e
    // Free tier allows a few requests per minute: wait once and retry before giving up.
    await sleep(15_000)
    try {
      msg = await request()
    } catch {
      ctx.used.push('who_is_this')
      return TEXT.busy[lang]
    }
  }
  const raw = String(msg.content || '')
  let people: { position?: string; match?: string | null; confidence?: string }[] = []
  try {
    people = JSON.parse(raw.slice(raw.lastIndexOf('{"people"'), raw.lastIndexOf('}') + 1)).people || []
  } catch {
    return null
  }
  if (!people.length) return null
  ctx.used.push('who_is_this')

  const seen = new Set<string>()
  const hits: { m: Member; position: string }[] = []
  for (const p of people) {
    const idx = /^R(\d+)$/i.exec(p.match || '')?.[1]
    const m = idx ? refs[Number(idx) - 1]?.m : undefined
    if (m && p.confidence !== 'low' && !seen.has(m.id)) {
      seen.add(m.id)
      hits.push({ m, position: p.position || 'only' })
    }
  }
  if (!hits.length) {
    ctx.ui.push({ type: 'show_family' })
    return TEXT.unsure[lang]
  }
  for (const h of hits) ctx.ui.push({ type: 'show_member', memberId: h.m.id, photo: true })
  const rel = (m: Member) => RELATION[m.relation]?.[lang] || ''
  if (people.length === 1 && hits.length === 1) return TEXT.match[lang](hits[0].m.name, rel(hits[0].m))
  const parts = hits.map((h) => {
    const where = POS[h.position]?.[lang]
    return `${where ? `${where}: ` : ''}${h.m.name}${rel(h.m) ? ` (${rel(h.m)})` : ''}`
  })
  return TEXT.many[lang](parts, people.length > hits.length)
}
