import { one, all, run, id, now, j } from '../db.ts'
import { config } from '../config.ts'
import { getPrefs } from '../prefs.ts'
import { asLang, type Lang, fmtDate, fmtTime, RELATION } from '../i18n.ts'
import { chat, aiEnabled, type ChatMessage } from './openai.ts'
import { TOOL_DEFS, runTool, type ToolCtx } from './tools.ts'
import { classifyRisk, SAFE, enforceSafety, type RiskKind } from './safety.ts'
import { basicAnswer } from './fallback.ts'

export type AssistantResult = {
  reply: string
  ui: any[]
  tools: string[]
  engine: 'openai' | 'basic' | 'safety'
  risk: RiskKind
  safetyOverride: boolean
  latencyMs: number
  sessionId: string
  lang: Lang
}

const LANG_NAME: Record<Lang, string> = { kk: 'Kazakh (қазақ тілі)', ru: 'Russian', en: 'English' }

/** Detect the language of the question (Kazakh-specific letters, Cyrillic, Latin). */
export function detectLang(text: string, fallback: Lang): Lang {
  if (/[әғқңөұүһі]/i.test(text)) return 'kk'
  if (/\b(бүгін|ертең|кім|қашан|қандай|маған|менің|сағат|қызым|ұлым)\b/i.test(text)) return 'kk'
  if (/[а-яё]/i.test(text)) return fallback === 'kk' ? 'kk' : 'ru'
  if (/[a-z]/i.test(text)) return 'en'
  return fallback
}

export function systemPrompt(personId: string, lang: Lang, vision: boolean) {
  const u = one<any>('SELECT name, timezone FROM users WHERE id = ?', personId)
  const p = one<any>('SELECT preferred_address FROM user_profiles WHERE user_id = ?', personId)
  const prefs = getPrefs(personId)
  const mascot = prefs.companionName || prefs.mascotName || (lang === 'en' ? 'Memoro' : 'Меморо')
  const family = all<any>('SELECT name, relation FROM family_members WHERE person_id = ? ORDER BY sort', personId)
  const brevity =
    prefs.mode === 'independent' ? 'Answer in 1–3 short sentences.' : 'Answer in 1–2 VERY short, simple sentences (max 20 words total).'
  const nowTs = now()
  return `You are ${mascot}, the friendly companion inside the ESIM AI app. You support ${u?.name}, a person living with memory difficulties.
Address them as "${p?.preferred_address || u?.name}". Reply ONLY in ${LANG_NAME[lang]}${lang === 'kk' ? ' using correct Kazakh Cyrillic letters (ә, ғ, қ, ң, ө, ұ, ү, һ, і)' : ''}.
Right now it is ${fmtDate(nowTs, u.timezone, 'en')}, ${fmtTime(nowTs, u.timezone, 'en')} (${u.timezone}).

COMMUNICATION RULES (dementia-friendly):
- ${brevity} Calm, warm, respectful. Plain words. No lists, no markdown, no emojis.
- At most ONE question per reply. Offer one concrete simple action when useful.
- Repeated questions are fine: answer patiently every time, never say "as I said" or "you already asked".
- Never argue, correct harshly, test their memory or quiz them. Never shame or blame.
- You are an AI helper, not a relative or a real person. Never pretend otherwise.

GROUNDING (critical):
- Facts about the user, family, schedule, visits, tasks and memories MUST come from tool results in this conversation. Always call the relevant tool first.
- Never invent names, relationships, biographies, dates, times, phone numbers or events. If tools return nothing, say:
  "${lang === 'kk' ? 'Менде бұл туралы әзірге ақпарат жоқ. Жақын адамыңызбен байланысуға көмектесейін бе?' : lang === 'en' ? "I don't have this information yet. Would you like me to help you contact someone close to you?" : 'У меня пока нет этой информации. Хотите, я помогу связаться с вашим близким человеком?'}"
- Things the user tells you about their life are NOT saved as facts. Don't confirm unverified claims; gently say you'll keep to what the family saved.
- A visit "planned (not yet confirmed)" is planned, not certain. An activity "not confirmed in time" means unknown — never say it was skipped.
- Saved close people: ${family.map((f) => `${f.name} (${RELATION[f.relation]?.en || f.relation})`).join(', ') || 'none yet'}.

SAFETY:
- No medical advice, diagnosis, or dosage changes. If unsure whether a medicine was taken: tell them NOT to take another dose until they check with family or a doctor, and offer to contact family (request_caregiver_contact).
- Possible emergency (pain, fall, breathing, confusion getting much worse, fire/gas): urge calling 112 or family immediately, and call request_caregiver_contact with reason "help".
- Never give step-by-step instructions for dangerous tasks (gas stove, electricity, medicines, sharp tools). Suggest doing it together with family.
- Don't comment on memory decline or dementia progression.

TOOLS: use them to look things up and to show things on screen (photos, buttons). To mark an activity done, use request_task_confirmation so the user taps the button themselves.${
    vision
      ? `

PHOTO MODE: the user sent a photo from their camera. Describe ONLY what is clearly visible, in 1–3 short sentences. If something is blurry, dark or not in the frame, say so honestly and suggest taking another photo or asking family. You cannot see outside the photo — never guess where an object is if it is not visible. Read visible text aloud if asked. Do NOT identify people by their face; if a person is in the photo, say you can't recognise people from photos and suggest opening the Family section.`
      : ''
  }`
}

function session(userId: string, sessionId: string | undefined, lang: Lang) {
  const s = sessionId ? one<any>('SELECT * FROM assistant_sessions WHERE id = ? AND user_id = ?', sessionId, userId) : null
  if (s && now() - s.last_at < 30 * 60 * 1000) return s.id as string
  const sid = id()
  run('INSERT INTO assistant_sessions (id, user_id, lang, started_at, last_at) VALUES (?,?,?,?,?)', sid, userId, lang, now(), now())
  return sid
}

export async function ask(input: { personId: string; text: string; image?: string; sessionId?: string; lang?: string; source?: string }): Promise<AssistantResult> {
  const t0 = Date.now()
  const user = one<any>('SELECT language, timezone FROM users WHERE id = ?', input.personId)
  const baseLang = asLang(input.lang || user.language)
  const lang = detectLang(input.text, baseLang)
  const sid = session(input.personId, input.sessionId, lang)
  const ctx: ToolCtx = { personId: input.personId, tz: user.timezone, lang, ui: [], used: [] }
  const risk = classifyRisk(input.text)
  let reply = ''
  let engine: AssistantResult['engine'] = 'openai'
  let override = false

  if (risk === 'emergency' || risk === 'med_uncertain' || risk === 'lost') {
    // High-risk: vetted response, no generation. Offer contact buttons immediately.
    reply = SAFE[risk][lang]
    await runTool('request_caregiver_contact', { reason: risk === 'emergency' ? 'help' : 'call' }, ctx)
    if (risk === 'emergency') ctx.ui.unshift({ type: 'emergency' })
    engine = 'safety'
  } else if (!aiEnabled() && risk) {
    // Basic mode never improvises on medical topics: vetted answer + contact options.
    reply = SAFE[risk][lang]
    await runTool('request_caregiver_contact', { reason: 'call' }, ctx)
    engine = 'safety'
  } else if (!aiEnabled()) {
    const b = await basicAnswer(input.text, ctx)
    reply = b
    engine = 'basic'
  } else {
    try {
      const history = all<any>('SELECT role, content FROM assistant_messages WHERE session_id = ? ORDER BY created_at DESC LIMIT 8', sid).reverse()
      const userContent: any = input.image
        ? [
            { type: 'text', text: input.text || (lang === 'en' ? 'What is in this photo?' : lang === 'kk' ? 'Суретте не бар?' : 'Что на этой фотографии?') },
            { type: 'image_url', image_url: { url: input.image, detail: 'low' } },
          ]
        : input.text
      const messages: ChatMessage[] = [
        { role: 'system', content: systemPrompt(input.personId, lang, !!input.image) },
        ...history.map((h) => ({ role: h.role, content: h.content }) as ChatMessage),
        { role: 'user', content: userContent },
      ]
      const tools = TOOL_DEFS.map((t) => ({ type: 'function', function: t }))
      for (let round = 0; round < 5; round++) {
        const msg = await chat({ model: input.image ? config.visionModel : config.chatModel, messages, tools, temperature: 0.2 })
        if (msg.tool_calls?.length) {
          messages.push({ role: 'assistant', content: msg.content || '', tool_calls: msg.tool_calls })
          for (const tc of msg.tool_calls) {
            let args: any = {}
            try {
              args = JSON.parse(tc.function.arguments || '{}')
            } catch {}
            const result = await runTool(tc.function.name, args, ctx)
            messages.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify(result) })
          }
          continue
        }
        reply = (msg.content || '').trim()
        break
      }
      if (!reply) reply = await basicAnswer(input.text, ctx)
      const enforced = enforceSafety(risk, reply, lang)
      reply = enforced.reply
      override = enforced.overridden
    } catch (e: any) {
      console.warn('[assistant] OpenAI failed, using basic engine:', e?.message)
      reply = await basicAnswer(input.text, ctx)
      engine = 'basic'
    }
  }
  const latencyMs = Date.now() - t0
  run('INSERT INTO assistant_messages (id, session_id, role, content, created_at) VALUES (?,?,?,?,?)', id(), sid, 'user', input.image ? `[photo] ${input.text}` : input.text, t0)
  run(
    'INSERT INTO assistant_messages (id, session_id, role, content, tools, latency_ms, engine, created_at) VALUES (?,?,?,?,?,?,?,?)',
    id(), sid, 'assistant', reply, JSON.stringify(ctx.used), latencyMs, engine, now(),
  )
  run('UPDATE assistant_sessions SET last_at = ?, lang = ? WHERE id = ?', now(), lang, sid)
  return { reply, ui: dedupeUi(ctx.ui), tools: ctx.used, engine, risk, safetyOverride: override, latencyMs, sessionId: sid, lang }
}

function dedupeUi(ui: any[]) {
  const seen = new Set<string>()
  return ui.filter((x) => {
    const k = JSON.stringify(x)
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}
