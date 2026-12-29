import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluateCron, describeCron, CRON_PRESETS } from './cron.mjs'

const FIXED_NOW = new Date('2026-01-15T10:03:00Z')

test('parses every-5-minute cron and computes exact next 5 UTC runs', () => {
  const res = evaluateCron('*/5 * * * *', { count: 5, fromDate: FIXED_NOW })
  assert.equal(res.error, undefined)
  assert.equal(res.description, 'Every 5 minutes')
  assert.deepEqual(
    res.nextRuns.map((r) => r.label),
    [
      '2026-01-15 10:05 UTC',
      '2026-01-15 10:10 UTC',
      '2026-01-15 10:15 UTC',
      '2026-01-15 10:20 UTC',
      '2026-01-15 10:25 UTC',
    ]
  )
})

test('parses weekdays 09:00 skipping Saturday and Sunday', () => {
  const friday = new Date('2026-01-16T08:00:00Z') // Friday
  const res = evaluateCron('0 9 * * 1-5', { count: 3, fromDate: friday })
  assert.equal(res.error, undefined)
  assert.equal(res.description, 'At 09:00 UTC, on Monday through Friday')
  assert.deepEqual(
    res.nextRuns.map((r) => r.label),
    [
      '2026-01-16 09:00 UTC',
      '2026-01-19 09:00 UTC',
      '2026-01-20 09:00 UTC',
    ]
  )
})

test('supports @daily alias, named months/weekdays, and day 7 as Sunday', () => {
  assert.equal(evaluateCron('@daily', { fromDate: FIXED_NOW }).expression, '0 0 * * *')
  const sun = evaluateCron('0 2 * * 7', { count: 1, fromDate: FIXED_NOW })
  assert.equal(sun.nextRuns[0].weekday, 'Sun')
  assert.equal(sun.nextRuns[0].label, '2026-01-18 02:00 UTC')

  const named = evaluateCron('30 8 * JAN MON', { count: 1, fromDate: FIXED_NOW })
  assert.equal(named.nextRuns[0].label, '2026-01-19 08:30 UTC')
})

test('handles all built-in presets without errors', () => {
  for (const preset of CRON_PRESETS) {
    const res = evaluateCron(preset.expr, { count: 5, fromDate: FIXED_NOW })
    assert.equal(res.error, undefined, `Preset "${preset.label}" failed: ${res.error}`)
    assert.equal(res.nextRuns.length, 5)
    assert.ok(describeCron(preset.expr).length > 5)
  }
})

test('returns clear validation errors for malformed expressions', () => {
  assert.match(evaluateCron('* * *').error, /Expected 5 fields/)
  assert.match(evaluateCron('99 * * * *').error, /Minute/)
  assert.match(evaluateCron('0 25 * * *').error, /Hour/)
  assert.match(evaluateCron('*/0 * * * *').error, /Step value/)
})
