import { config } from '../config.ts'
import { AIError, type ChatReply, type ChatRequest } from './openai.ts'

export async function geminiChat({ max_tokens = 600, ...body }: ChatRequest): Promise<ChatReply> {
  const response = await fetch('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.geminiKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      ...body,
      // Callers may ask for a specific Gemini model (e.g. Flash for face comparison); otherwise the default chat model.
      model: body.model?.startsWith('gemini') ? body.model : config.geminiModel,
      max_completion_tokens: max_tokens,
      reasoning_effort: 'low',
    }),
    signal: AbortSignal.timeout(body.model?.startsWith('gemini') ? 50_000 : 25_000),
  })
  if (!response.ok) throw new AIError(response.status, `Gemini HTTP ${response.status}`)
  const data = (await response.json()) as { choices?: { message?: ChatReply }[] }
  const message = data.choices?.[0]?.message
  if (!message) throw new AIError(502, 'Empty Gemini response')
  return message
}
