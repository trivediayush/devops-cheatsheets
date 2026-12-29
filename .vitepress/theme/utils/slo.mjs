export const SLO_TARGETS = [
  { label: '99.5%', value: 99.5 },
  { label: '99.9%', value: 99.9 },
  { label: '99.95%', value: 99.95 },
  { label: '99.99%', value: 99.99 },
]

export const SLO_WINDOWS = [
  { label: '28 days', days: 28 },
  { label: '30 days', days: 30 },
  { label: '90 days', days: 90 },
]

export function formatDuration(totalSeconds) {
  if (totalSeconds <= 0) return '0s'
  const rounded = Math.round(totalSeconds)
  const days = Math.floor(rounded / 86400)
  const hours = Math.floor((rounded % 86400) / 3600)
  const minutes = Math.floor((rounded % 3600) / 60)
  const seconds = rounded % 60

  const parts = []
  if (days > 0) parts.push(`${days}d`)
  if (hours > 0) parts.push(`${hours}h`)
  if (minutes > 0) parts.push(`${minutes}m`)
  if (seconds > 0 && days === 0) parts.push(`${seconds}s`)
  return parts.join(' ') || '0s'
}

export function calculateSloBudget({
  targetPercent = 99.9,
  windowDays = 30,
  serviceName = 'checkout-api',
} = {}) {
  const target = Number(targetPercent)
  const days = Number(windowDays)
  const safeService = String(serviceName || 'checkout-api').trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-') || 'api'

  if (!Number.isFinite(target) || target <= 0 || target >= 100) {
    return { error: 'SLO target must be between 0 and 100 (e.g. 99.9, 99.95, 99.99).' }
  }
  if (!Number.isFinite(days) || days < 1 || days > 365) {
    return { error: 'Compliance window must be between 1 and 365 days.' }
  }

  const errorBudgetRatio = 1 - target / 100
  const totalSeconds = days * 86400
  const allowedDowntimeSeconds = totalSeconds * errorBudgetRatio
  const allowedDowntimeMinutes = allowedDowntimeSeconds / 60
  const allowedDowntimeHours = allowedDowntimeSeconds / 3600
  const windowHours = days * 24

  // Standard Google SRE Workbook MWMBR alerts (scaled to selected window hours).
  const burnSpecs = [
    { severity: 'Page', burnRate: 14.4, longLabel: '1h', longHours: 1, shortLabel: '5m' },
    { severity: 'Page', burnRate: 6.0, longLabel: '6h', longHours: 6, shortLabel: '30m' },
    { severity: 'Ticket', burnRate: 3.0, longLabel: '1d', longHours: 24, shortLabel: '2h' },
    { severity: 'Ticket', burnRate: 1.0, longLabel: '3d', longHours: 72, shortLabel: '6h' },
  ]

  const burnRates = burnSpecs.map((spec) => {
    const budgetConsumedPct = (spec.burnRate * spec.longHours * 100) / windowHours
    const errorRatioThreshold = errorBudgetRatio * spec.burnRate
    return {
      severity: spec.severity,
      burnRate: spec.burnRate,
      longWindow: spec.longLabel,
      shortWindow: spec.shortLabel,
      budgetConsumedPct: Number(budgetConsumedPct.toFixed(1)),
      errorRatioPct: Number((errorRatioThreshold * 100).toFixed(4)),
      errorRatioRaw: Number(errorRatioThreshold.toPrecision(4)),
    }
  })

  const pageFast = burnRates[0]
  const pageSlow = burnRates[1]

  const prometheusYaml = `groups:
  - name: ${safeService}-slo-alerts
    rules:
      - alert: ${safeService}FastErrorBudgetBurn
        expr: |
          (
            slo:http_errors:ratio_rate1h{service="${safeService}"} > (${pageFast.burnRate} * ${Number(errorBudgetRatio.toPrecision(4))})
            and
            slo:http_errors:ratio_rate5m{service="${safeService}"} > (${pageFast.burnRate} * ${Number(errorBudgetRatio.toPrecision(4))})
          )
          or
          (
            slo:http_errors:ratio_rate6h{service="${safeService}"} > (${pageSlow.burnRate} * ${Number(errorBudgetRatio.toPrecision(4))})
            and
            slo:http_errors:ratio_rate30m{service="${safeService}"} > (${pageSlow.burnRate} * ${Number(errorBudgetRatio.toPrecision(4))})
          )
        labels:
          severity: critical
          slo_target: "${target}%"
        annotations:
          summary: "${safeService} burning ${target}% (${days}d) error budget fast"`

  const slothYaml = `version: "prometheus/v1"
service: "${safeService}"
labels:
  team: "platform"
slos:
  - name: "requests-availability"
    objective: ${target}
    description: "${days}d availability SLO for ${safeService}"
    sli:
      events:
        error_query: sum(rate(http_requests_total{service="${safeService}",code=~"5.."}[{{.window}}]))
        total_query: sum(rate(http_requests_total{service="${safeService}"}[{{.window}}]))
    alerting:
      name: "${safeService}HighErrorRate"
      page_alert:
        labels:
          severity: critical
      ticket_alert:
        labels:
          severity: warning`

  return {
    targetPercent: target,
    windowDays: days,
    errorBudgetPct: Number((errorBudgetRatio * 100).toFixed(4)),
    allowedDowntimeSeconds,
    allowedDowntimeMinutes: Number(allowedDowntimeMinutes.toFixed(2)),
    allowedDowntimeHours: Number(allowedDowntimeHours.toFixed(2)),
    allowedDowntimeFormatted: formatDuration(allowedDowntimeSeconds),
    failedRequestsPerMillion: Math.round(errorBudgetRatio * 1_000_000),
    burnRates,
    prometheusYaml,
    slothYaml,
  }
}
