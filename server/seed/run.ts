import { seedDemo } from './demo.ts'
const lang = (process.argv[2] || 'ru') as any
const tz = process.argv[3] || Intl.DateTimeFormat().resolvedOptions().timeZone
console.log(seedDemo(lang, tz))
