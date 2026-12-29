const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DOW_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTH_MAP = Object.fromEntries(MONTH_NAMES.map((m, i) => [m.toUpperCase(), i + 1]))
const DOW_MAP = {
  SUN: 0,
  MON: 1,
  TUE: 2,
  WED: 3,
  THU: 4,
  FRI: 5,
  SAT: 6,
}

export const CRON_ALIASES = {
  '@yearly': '0 0 1 1 *',
  '@annually': '0 0 1 1 *',
  '@monthly': '0 0 1 * *',
  '@weekly': '0 0 * * 0',
  '@daily': '0 0 * * *',
  '@midnight': '0 0 * * *',
  '@hourly': '0 * * * *',
}

export const CRON_PRESETS = [
  { label: 'Every 5 min', expr: '*/5 * * * *' },
  { label: 'Daily 03:00 UTC', expr: '0 3 * * *' },
  { label: 'Weekdays 09:00', expr: '0 9 * * 1-5' },
  { label: 'Hourly :00', expr: '0 * * * *' },
  { label: 'Sunday 02:00', expr: '0 2 * * 0' },
  { label: 'Monthly 1st', expr: '0 0 1 * *' },
]

function normalizeToken(token, map) {
  const upper = token.toUpperCase()
  if (map && Object.prototype.hasOwnProperty.call(map, upper)) {
    return map[upper]
  }
  if (!/^\d+$/.test(token)) return NaN
  return Number.parseInt(token, 10)
}

export function parseCronField(raw, min, max, { allowSevenAsZero = false, names = null } = {}) {
  const text = String(raw || '').trim()
  if (!text) return { error: 'Field cannot be empty.' }

  const isWildcard = text === '*'
  const values = new Set()
  const parts = text.split(',')

  for (const part of parts) {
    const trimmed = part.trim()
    if (!trimmed) return { error: `Invalid empty segment in "${text}".` }

    const stepSplit = trimmed.split('/')
    if (stepSplit.length > 2) return { error: `Too many "/" characters in "${trimmed}".` }

    const rangeExpr = stepSplit[0]
    let step = 1
    if (stepSplit.length === 2) {
      if (!/^\d+$/.test(stepSplit[1])) {
        return { error: `Invalid step value "${stepSplit[1]}" in "${trimmed}".` }
      }
      step = Number.parseInt(stepSplit[1], 10)
      if (step < 1) return { error: `Step value must be at least 1 in "${trimmed}".` }
    }

    let start = min
    let end = max

    if (rangeExpr === '*') {
      start = min
      end = max
    } else if (rangeExpr.includes('-')) {
      const bounds = rangeExpr.split('-')
      if (bounds.length !== 2) return { error: `Invalid range "${rangeExpr}".` }
      start = normalizeToken(bounds[0], names)
      end = normalizeToken(bounds[1], names)
      if (Number.isNaN(start) || Number.isNaN(end)) {
        return { error: `Invalid range bounds in "${rangeExpr}".` }
      }
      if (allowSevenAsZero && end === 7 && start <= 6) {
        // Handle e.g. 5-7 (Fri-Sun) cleanly by inserting 0 as well.
        for (let v = start; v <= 6; v += step) values.add(v)
        values.add(0)
        continue
      }
      if (allowSevenAsZero && start === 7) start = 0
      if (allowSevenAsZero && end === 7) end = 0
      if (start < min || end > max || start > end) {
        return { error: `Range "${rangeExpr}" is out of bounds (${min}–${max}).` }
      }
    } else {
      let value = normalizeToken(rangeExpr, names)
      if (Number.isNaN(value)) return { error: `Invalid value "${rangeExpr}".` }
      if (allowSevenAsZero && value === 7) value = 0
      if (value < min || value > max) {
        return { error: `Value ${value} is out of bounds (${min}–${max}).` }
      }
      start = value
      end = stepSplit.length === 2 ? max : value
    }

    for (let v = start; v <= end; v += step) {
      values.add(allowSevenAsZero && v === 7 ? 0 : v)
    }
  }

  return {
    raw: text,
    isWildcard,
    values: Array.from(values).sort((a, b) => a - b),
  }
}

function pad2(n) {
  return String(n).padStart(2, '0')
}

function formatOrdinal(n) {
  const mod100 = n % 100
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`
  switch (n % 10) {
    case 1: return `${n}st`
    case 2: return `${n}nd`
    case 3: return `${n}rd`
    default: return `${n}th`
  }
}

function formatDowLabel(raw) {
  if (raw === '1-5' || raw.toUpperCase() === 'MON-FRI') return 'Monday through Friday'
  if (raw === '0,6' || raw === '6,0' || raw === '6,7') return 'weekends (Sat & Sun)'
  const parsed = parseCronField(raw, 0, 7, { allowSevenAsZero: true, names: DOW_MAP })
  if (parsed.error) return raw
  if (parsed.values.length === 1) return `every ${DOW_NAMES[parsed.values[0]]}`
  return parsed.values.map((d) => DOW_NAMES[d].slice(0, 3)).join(', ')
}

function formatMonthLabel(raw) {
  const parsed = parseCronField(raw, 1, 12, { names: MONTH_MAP })
  if (parsed.error) return raw
  return parsed.values.map((m) => MONTH_NAMES[m - 1]).join(', ')
}

export function describeCron(rawExpr) {
  const expanded = CRON_ALIASES[String(rawExpr || '').trim().toLowerCase()] || String(rawExpr || '').trim()
  const parts = expanded.split(/\s+/).filter(Boolean)
  if (parts.length !== 5) return ''
  const [min, hour, dom, month, dow] = parts

  let timePart = ''
  if (min === '*' && hour === '*') {
    timePart = 'Every minute'
  } else if (/^\*\/(\d+)$/.test(min) && hour === '*') {
    const step = Number(min.split('/')[1])
    timePart = step === 1 ? 'Every minute' : `Every ${step} minutes`
  } else if (/^\d+$/.test(min) && hour === '*') {
    timePart = `At minute :${pad2(Number(min))} past every hour`
  } else if (/^\d+$/.test(min) && /^\*\/(\d+)$/.test(hour)) {
    const step = Number(hour.split('/')[1])
    timePart = `Every ${step} hours at :${pad2(Number(min))}`
  } else if (/^\d+$/.test(min) && /^\d+$/.test(hour)) {
    timePart = `At ${pad2(Number(hour))}:${pad2(Number(min))} UTC`
  } else if (/^\*\/(\d+)$/.test(min) && /^\d+-\d+$/.test(hour)) {
    const [h1, h2] = hour.split('-').map(Number)
    timePart = `Every ${min.split('/')[1]} minutes from ${pad2(h1)}:00 to ${pad2(h2)}:59 UTC`
  } else if (/^\d+$/.test(min) && hour.includes(',')) {
    const hours = hour.split(',').map((h) => `${pad2(Number(h))}:${pad2(Number(min))}`).join(', ')
    timePart = `At ${hours} UTC`
  } else {
    timePart = `At minute (${min}), hour (${hour}) UTC`
  }

  const qualifiers = []
  if (dom !== '*' && dow !== '*') {
    const domText = /^\d+$/.test(dom) ? `the ${formatOrdinal(Number(dom))}` : `day ${dom}`
    qualifiers.push(`on ${domText} of the month or ${formatDowLabel(dow)}`)
  } else if (dom !== '*') {
    if (/^\d+$/.test(dom)) {
      qualifiers.push(`on the ${formatOrdinal(Number(dom))} day of the month`)
    } else if (/^\*\/(\d+)$/.test(dom)) {
      qualifiers.push(`every ${dom.split('/')[1]} days`)
    } else {
      qualifiers.push(`on day(s) ${dom} of the month`)
    }
  } else if (dow !== '*') {
    qualifiers.push(`on ${formatDowLabel(dow)}`)
  }

  if (month !== '*') {
    qualifiers.push(`in ${formatMonthLabel(month)}`)
  }

  if (!qualifiers.length) {
    if (min !== '*' && hour !== '*' && /^\d+$/.test(min) && /^\d+$/.test(hour)) {
      return `${timePart}, every day`
    }
    return timePart
  }
  return `${timePart}, ${qualifiers.join(', ')}`
}

export function formatUtcTimestamp(date) {
  const y = date.getUTCFullYear()
  const mo = pad2(date.getUTCMonth() + 1)
  const d = pad2(date.getUTCDate())
  const h = pad2(date.getUTCHours())
  const mi = pad2(date.getUTCMinutes())
  return `${y}-${mo}-${d} ${h}:${mi} UTC`
}

export function getNextCronRuns(parsedFields, count = 5, fromDate = new Date()) {
  const { minute, hour, dom, month, dow } = parsedFields
  const minSet = new Set(minute.values)
  const hourSet = new Set(hour.values)
  const domSet = new Set(dom.values)
  const monthSet = new Set(month.values)
  const dowSet = new Set(dow.values)

  // Start at the next full UTC minute strictly after fromDate.
  const cursor = new Date(Date.UTC(
    fromDate.getUTCFullYear(),
    fromDate.getUTCMonth(),
    fromDate.getUTCDate(),
    fromDate.getUTCHours(),
    fromDate.getUTCMinutes() + 1,
    0,
    0
  ))

  const runs = []
  const maxYear = fromDate.getUTCFullYear() + 5
  let guard = 0

  while (runs.length < count && cursor.getUTCFullYear() <= maxYear && guard < 100000) {
    guard += 1

    const m = cursor.getUTCMonth() + 1
    if (!monthSet.has(m)) {
      cursor.setUTCMonth(cursor.getUTCMonth() + 1, 1)
      cursor.setUTCHours(0, 0, 0, 0)
      continue
    }

    const dayOfMonth = cursor.getUTCDate()
    const dayOfWeek = cursor.getUTCDay()
    const domMatch = domSet.has(dayOfMonth)
    const dowMatch = dowSet.has(dayOfWeek)
    // Standard Vixie cron: if both DOM and DOW are restricted, either match fires.
    const dayMatches = !dom.isWildcard && !dow.isWildcard
      ? (domMatch || dowMatch)
      : (domMatch && dowMatch)

    if (!dayMatches) {
      cursor.setUTCDate(cursor.getUTCDate() + 1)
      cursor.setUTCHours(0, 0, 0, 0)
      continue
    }

    if (!hourSet.has(cursor.getUTCHours())) {
      cursor.setUTCHours(cursor.getUTCHours() + 1, 0, 0, 0)
      continue
    }

    if (!minSet.has(cursor.getUTCMinutes())) {
      cursor.setUTCMinutes(cursor.getUTCMinutes() + 1, 0, 0)
      continue
    }

    runs.push({
      iso: cursor.toISOString(),
      label: formatUtcTimestamp(cursor),
      weekday: DOW_NAMES[dayOfWeek].slice(0, 3),
    })
    cursor.setUTCMinutes(cursor.getUTCMinutes() + 1, 0, 0)
  }

  return runs
}

export function evaluateCron(rawExpr, { count = 5, fromDate = new Date() } = {}) {
  const input = String(rawExpr || '').trim()
  if (!input) return { error: 'Enter a 5-field cron expression or pick a preset.' }

  const expanded = CRON_ALIASES[input.toLowerCase()] || input
  const parts = expanded.split(/\s+/).filter(Boolean)
  if (parts.length !== 5) {
    return { error: `Expected 5 fields (minute hour day-of-month month day-of-week), got ${parts.length}.` }
  }

  const minute = parseCronField(parts[0], 0, 59)
  if (minute.error) return { error: `Minute: ${minute.error}` }

  const hour = parseCronField(parts[1], 0, 23)
  if (hour.error) return { error: `Hour: ${hour.error}` }

  const dom = parseCronField(parts[2], 1, 31)
  if (dom.error) return { error: `Day of month: ${dom.error}` }

  const month = parseCronField(parts[3], 1, 12, { names: MONTH_MAP })
  if (month.error) return { error: `Month: ${month.error}` }

  const dow = parseCronField(parts[4], 0, 7, { allowSevenAsZero: true, names: DOW_MAP })
  if (dow.error) return { error: `Day of week: ${dow.error}` }

  const fields = { minute, hour, dom, month, dow }
  return {
    expression: expanded,
    parts,
    description: describeCron(expanded),
    nextRuns: getNextCronRuns(fields, count, fromDate),
  }
}
