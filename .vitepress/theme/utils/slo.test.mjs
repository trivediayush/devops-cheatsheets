import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateSloBudget, formatDuration } from './slo.mjs'

test('computes exact error budget downtime for 99.9% over 30 days', () => {
  const res = calculateSloBudget({ targetPercent: 99.9, windowDays: 30, serviceName: 'checkout' })
  assert.equal(res.error, undefined)
  assert.equal(res.allowedDowntimeFormatted, '43m 12s')
  assert.equal(res.failedRequestsPerMillion, 1000)
  assert.equal(res.burnRates[0].burnRate, 14.4)
  assert.equal(res.burnRates[0].budgetConsumedPct, 2)
  assert.equal(res.burnRates[1].burnRate, 6)
  assert.equal(res.burnRates[1].budgetConsumedPct, 5)
})

test('computes exact error budget for 99.99% over 28 and 90 days', () => {
  const d28 = calculateSloBudget({ targetPercent: 99.99, windowDays: 28 })
  assert.equal(d28.allowedDowntimeFormatted, '4m 2s')
  assert.equal(d28.failedRequestsPerMillion, 100)

  const d90 = calculateSloBudget({ targetPercent: 99.99, windowDays: 90 })
  assert.equal(d90.allowedDowntimeFormatted, '12m 58s')
})

test('generates copy-ready Prometheus and Sloth alert snippets', () => {
  const res = calculateSloBudget({ targetPercent: 99.95, windowDays: 30, serviceName: 'Billing API' })
  assert.match(res.prometheusYaml, /billing-apiFastErrorBudgetBurn/)
  assert.match(res.prometheusYaml, /14\.4 \* 0\.0005/)
  assert.match(res.slothYaml, /objective: 99\.95/)
})

test('validates bounds and formats duration cleanly', () => {
  assert.ok(calculateSloBudget({ targetPercent: 100 }).error)
  assert.ok(calculateSloBudget({ targetPercent: 0 }).error)
  assert.ok(calculateSloBudget({ windowDays: 0 }).error)
  assert.equal(formatDuration(90061), '1d 1h 1m')
})
