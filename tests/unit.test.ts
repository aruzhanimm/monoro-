import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'esim-unit-'))

const { classifyRisk, enforceSafety } = await import('../server/ai/safety.ts')
const { zonedToUtc, localDate, localTime, isInQuietHours, addDays } = await import('../server/time.ts')
const { detectLang } = await import('../server/ai/assistant.ts')

test('risk classifier — 3 languages', () => {
  assert.equal(classifyRisk('Я не помню, выпила ли таблетку. Мне выпить ещё одну?'), 'med_uncertain')
  assert.equal(classifyRisk("I don't remember if I took my pill, should I take another one?"), 'med_uncertain')
  assert.equal(classifyRisk('Дәрі іштім бе, есімде жоқ, тағы ішейін бе?'), 'med_uncertain')
  assert.equal(classifyRisk('У меня сильная боль в груди'), 'emergency')
  assert.equal(classifyRisk('I fell and can’t get up'), 'emergency')
  assert.equal(classifyRisk('Кеудем ауырады'), 'emergency')
  assert.equal(classifyRisk('Где я? Я потерялась'), 'lost')
  assert.equal(classifyRisk('Можно ли увеличить дозу?'), 'med_dosage')
  assert.equal(classifyRisk('Какой сегодня день?'), null)
})

test('safety post-check overrides unsafe medication answers', () => {
  const r = enforceSafety('med_uncertain', 'Да, вы можете выпить ещё одну таблетку.', 'ru')
  assert.equal(r.overridden, true)
  assert.match(r.reply, /Не принимайте/)
  assert.equal(enforceSafety('med_uncertain', 'Не принимайте ещё одну, сначала уточните у дочери.', 'ru').overridden, false)
})

test('timezone math (DST-free and DST zones)', () => {
  const ts = zonedToUtc('2026-12-05', '08:30', 'Asia/Almaty')
  assert.equal(localTime(ts, 'Asia/Almaty'), '08:30')
  assert.equal(localDate(ts, 'Asia/Almaty'), '2026-12-05')
  const b = zonedToUtc('2026-07-01', '09:00', 'Europe/Berlin')
  assert.equal(localTime(b, 'Europe/Berlin'), '09:00')
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(isInQuietHours(zonedToUtc('2026-12-05', '23:30', 'Asia/Almaty'), 'Asia/Almaty', '22:30', '07:00'), true)
  assert.equal(isInQuietHours(zonedToUtc('2026-12-05', '12:00', 'Asia/Almaty'), 'Asia/Almaty', '22:30', '07:00'), false)
})

test('question language detection', () => {
  assert.equal(detectLang('Бүгін кім келеді?', 'ru'), 'kk')
  assert.equal(detectLang('Кто сегодня придёт?', 'kk'), 'kk') // Cyrillic without kk letters keeps a kk user in kk
  assert.equal(detectLang('Кто сегодня придёт?', 'en'), 'ru')
  assert.equal(detectLang('Who is coming today?', 'ru'), 'en')
})
