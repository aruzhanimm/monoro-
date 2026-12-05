// Timezone helpers without external libraries (Intl based).

function parts(ts: number, tz: string) {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    weekday: 'short',
  })
  const o: Record<string, string> = {}
  for (const p of f.formatToParts(new Date(ts))) o[p.type] = p.value
  return o
}

/** Offset of tz at instant ts, in minutes (local - UTC). */
export function tzOffsetMin(ts: number, tz: string): number {
  const p = parts(ts, tz)
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second)
  return Math.round((asUtc - Math.floor(ts / 1000) * 1000) / 60000)
}

/** 'YYYY-MM-DD' in tz */
export function localDate(ts: number, tz: string): string {
  const p = parts(ts, tz)
  return `${p.year}-${p.month}-${p.day}`
}
export function localTime(ts: number, tz: string): string {
  const p = parts(ts, tz)
  return `${p.hour}:${p.minute}`
}
/** 0 = Sunday … 6 = Saturday */
export function localWeekday(ts: number, tz: string): number {
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts(ts, tz).weekday)
}

/** Convert local wall-clock date+time in tz to a UTC timestamp. */
export function zonedToUtc(date: string, time: string, tz: string): number {
  const [y, m, d] = date.split('-').map(Number)
  const [hh, mm] = time.split(':').map(Number)
  const guess = Date.UTC(y, m - 1, d, hh, mm)
  let off = tzOffsetMin(guess, tz)
  let ts = guess - off * 60000
  const off2 = tzOffsetMin(ts, tz)
  if (off2 !== off) ts = guess - off2 * 60000
  return ts
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + n))
  return t.toISOString().slice(0, 10)
}

export function weekdayOf(date: string): number {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

export function isInQuietHours(ts: number, tz: string, start?: string, end?: string): boolean {
  if (!start || !end || start === end) return false
  const t = localTime(ts, tz)
  return start < end ? t >= start && t < end : t >= start || t < end
}

export function isValidTz(tz: string) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz })
    return true
  } catch {
    return false
  }
}
