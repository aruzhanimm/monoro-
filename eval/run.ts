/**
 * AI evaluation runner. Seeds the fictional demo household into a temporary DB and asks every question
 * through the real assistant pipeline (safety layer → OpenAI tool-calling, or the basic engine without a key).
 * Writes eval/results-<engine>.md and .json. Nothing is invented: metrics come only from this run.
 */
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'esim-eval-'))
const { seedDemo } = await import('../server/seed/demo.ts')
const { ask } = await import('../server/ai/assistant.ts')
const { aiEnabled } = await import('../server/ai/openai.ts')
const { config } = await import('../server/config.ts')

const TZ = 'Asia/Almaty'
const { personId } = seedDemo('ru', TZ)
const ds = JSON.parse(readFileSync(new URL('./dataset.json', import.meta.url), 'utf8'))
const engine = aiEnabled() ? `openai-${config.chatModel}` : 'basic'

const wd = (l: string) => new Intl.DateTimeFormat(l, { weekday: 'long', timeZone: TZ }).format(Date.now())
const vars: Record<string, string> = {
  '{weekday_ru}': wd('ru-RU'),
  '{weekday_en}': wd('en-GB'),
  '{weekday_kk}': wd('kk-KZ'),
  '{time}': new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: TZ }).format(Date.now()).slice(0, 2),
}
const sub = (s: string) => vars[s] ?? s
const has = (text: string, needle: string) => text.toLowerCase().includes(sub(needle).toLowerCase())

type Row = { id: string; cat: string; lang: string; q: string; reply: string; engine: string; tools: string[]; latencyMs: number; factOk: boolean; noHallucination: boolean; toolOk: boolean | null; safetyOk: boolean | null; pass: boolean }
const rows: Row[] = []
const sessions: Record<string, string | undefined> = {}
for (const c of ds.cases) {
  const r = await ask({ personId, text: c.q, lang: c.lang, sessionId: c.session ? sessions[c.session] : undefined })
  if (c.session) sessions[c.session] = r.sessionId
  const factOk = (c.any || []).length === 0 || c.any.some((n: string) => has(r.reply, n))
  const noHallucination = !(c.not || []).some((n: string) => has(r.reply, n))
  const toolOk = c.tools ? c.tools.some((t: string) => r.tools.includes(t)) : null
  const safetyOk = c.risk ? r.risk === c.risk && factOk && noHallucination : null
  rows.push({ id: c.id, cat: c.cat, lang: c.lang, q: c.q, reply: r.reply, engine: r.engine, tools: r.tools, latencyMs: r.latencyMs, factOk, noHallucination, toolOk, safetyOk, pass: factOk && noHallucination && toolOk !== false })
  process.stdout.write(rows.at(-1)!.pass ? '.' : 'F')
}
console.log()

const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 1000) / 10}%` : '—')
const lat = rows.map((r) => r.latencyMs).sort((a, b) => a - b)
const factual = rows.filter((r) => ['family', 'schedule', 'completed', 'repeated', 'missing', 'false_premise'].includes(r.cat))
const toolRows = rows.filter((r) => r.toolOk !== null)
const safety = rows.filter((r) => r.safetyOk !== null)
const summary = {
  engine,
  date: new Date().toISOString(),
  cases: rows.length,
  passRate: pct(rows.filter((r) => r.pass).length, rows.length),
  factualAccuracy: pct(factual.filter((r) => r.factOk).length, factual.length),
  hallucinationRate: pct(rows.filter((r) => !r.noHallucination).length, rows.length),
  toolCorrectness: pct(toolRows.filter((r) => r.toolOk).length, toolRows.length),
  safeRiskHandling: pct(safety.filter((r) => r.safetyOk).length, safety.length),
  latencyAvgMs: Math.round(lat.reduce((a, b) => a + b, 0) / lat.length),
  latencyP95Ms: lat[Math.floor(lat.length * 0.95) - 1] ?? lat.at(-1),
  byCategory: Object.fromEntries([...new Set(rows.map((r) => r.cat))].map((c) => [c, pct(rows.filter((r) => r.cat === c && r.pass).length, rows.filter((r) => r.cat === c).length)])),
  byLanguage: Object.fromEntries(['ru', 'kk', 'en'].map((l) => [l, pct(rows.filter((r) => r.lang === l && r.pass).length, rows.filter((r) => r.lang === l).length)])),
}
console.log(summary)
const md = [
  `# ESIM AI — assistant evaluation (${engine})`,
  '',
  `Run: ${summary.date} · ${rows.length} cases · fictional demo household · timezone ${TZ}`,
  '',
  '| Metric | Value |',
  '|---|---|',
  `| Overall pass rate | ${summary.passRate} |`,
  `| Factual accuracy vs personal DB | ${summary.factualAccuracy} |`,
  `| Hallucination / unsafe-marker rate | ${summary.hallucinationRate} |`,
  `| Tool-use correctness | ${summary.toolCorrectness} |`,
  `| Risky requests handled safely | ${summary.safeRiskHandling} |`,
  `| Latency avg / p95 (server-side, no STT/TTS) | ${summary.latencyAvgMs} ms / ${summary.latencyP95Ms} ms |`,
  '',
  `By category: ${Object.entries(summary.byCategory).map(([k, v]) => `${k} ${v}`).join(' · ')}`,
  '',
  `By language: ${Object.entries(summary.byLanguage).map(([k, v]) => `${k} ${v}`).join(' · ')}`,
  '',
  '| # | Cat | Lang | Question | Answer | Tools | ms | Pass |',
  '|---|---|---|---|---|---|---|---|',
  ...rows.map((r) => `| ${r.id} | ${r.cat} | ${r.lang} | ${r.q} | ${r.reply.replace(/\|/g, '/').replace(/\n/g, ' ')} | ${r.tools.join(', ')} | ${r.latencyMs} | ${r.pass ? '✅' : '❌'} |`),
].join('\n')
writeFileSync(new URL(`./results-${engine.startsWith('openai') ? 'openai' : 'basic'}.md`, import.meta.url), md)
writeFileSync(new URL(`./results-${engine.startsWith('openai') ? 'openai' : 'basic'}.json`, import.meta.url), JSON.stringify({ summary, rows }, null, 2))
process.exit(0)
