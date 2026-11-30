# OpenSLO, Sloth & Multi-Window Burn-Rate Alerting Cheatsheet

Static threshold alerts (`CPU > 80%`, `5xx > 1%`) either wake engineers at 3 AM for harmless blips or stay silent during slow brownouts. In 2026–2027, mature SRE teams codify reliability as **SLO-as-Code** using **OpenSLO** and **Sloth**, generating Google-SRE **Multi-Window, Multi-Burn-Rate (MWMB)** Prometheus rules and automatically **freezing CI/CD rollouts** when error budgets are exhausted.

---

## 1. SLO-as-Code Architecture & Deployment Gating

```text
Git Repo: services/checkout/slo.yaml (OpenSLO / Sloth Spec)
      │  CI generates PrometheusRule CRD via `sloth generate`
      ▼
Prometheus / VictoriaMetrics (Recording Rules + MWMB Burn-Rate Alerts)
  ├─ Fast Burn (14.4x over 5m & 1h)  ──► Page On-Call (2% budget burned in 1h!)
  ├─ Slow Burn (3x over 6h & 3d)     ──► Ticket / Slack (low urgency, high signal)
  └─ Error Budget Remaining Metric   ──► Argo Rollouts AnalysisTemplate / CI Gate
                                          └─ Auto-aborts Canary if burn rate > 5x!
```

---

## 2. Sloth SLO-as-Code Specification (`checkout-slo.yaml`)

One 35-line Sloth spec generates **~200 lines of battle-tested Prometheus recording rules, metadata metrics, and multi-window burn-rate alerts** automatically.

```yaml
version: "prometheus/v1"
service: "checkout-api"
labels:
  owner: "payments-sre"
  tier: "tier-1"
slos:
  # 1. Availability SLO (99.95% over 30 days = 21.6 minutes total error budget!)
  - name: "requests-availability"
    objective: 99.95
    description: "99.95% of non-4xx checkout HTTP requests succeed"
    sli:
      events:
        error_query: >-
          sum(rate(http_requests_total{service="checkout-api",status=~"5.."}[{{.window}}]))
        total_query: >-
          sum(rate(http_requests_total{service="checkout-api",status!~"4.."}[{{.window}}]))
    alerting:
      name: CheckoutApiHighErrorBurn
      labels:
        category: "availability"
      page_alert:
        labels:
          severity: "critical"
          routing: "pagerduty-payments"
      ticket_alert:
        labels:
          severity: "warning"
          routing: "slack-payments"

  # 2. Latency SLO (99% of requests finish under 300ms)
  - name: "requests-latency"
    objective: 99.0
    description: "99% of checkout requests complete within 300ms"
    sli:
      events:
        error_query: >-
          sum(rate(http_request_duration_seconds_count{service="checkout-api"}[{{.window}}]))
          - sum(rate(http_request_duration_seconds_bucket{service="checkout-api",le="0.3"}[{{.window}}]))
        total_query: >-
          sum(rate(http_request_duration_seconds_count{service="checkout-api"}[{{.window}}]))
    alerting:
      name: CheckoutApiLatencyBurn
      page_alert:
        labels: { severity: "critical" }
```

### Generate & Validate Kubernetes `PrometheusRule` in CI

```bash
# Generate standard Prometheus Operator CRD directly from Sloth spec
sloth generate -i slos/checkout-slo.yaml -o k8s/prometheus-rule-checkout-slo.yaml --kube

# Validate generated PromQL rules with promtool before merging PR!
promtool check rules k8s/prometheus-rule-checkout-slo.yaml

# Convert OpenSLO spec to Sloth/Prometheus using openslo/oslo CLI
oslo validate -f slos/openslo-checkout.yaml
```

---

## 3. Multi-Window, Multi-Burn-Rate (MWMB) Reference Table

Why **two windows** (Long + Short)? The **long window** confirms sustained budget burn; the **short window** (`1/12` of long) ensures alerts **auto-resolve fast** once the incident is mitigated (no lingering zombie pages!).

| Severity | Burn Rate | 30-Day Budget Consumed | Long Window | Short Window | Action |
| --- | --- | --- | --- | --- | --- |
| **Page (Critical)** | **14.4×** | 2% in 1 hour (exhausted in 2d) | `1h` | `5m` | Immediate PagerDuty page |
| **Page (Critical)** | **6×** | 5% in 6 hours (exhausted in 5d) | `6h` | `30m` | Immediate PagerDuty page |
| **Ticket (High)** | **3×** | 10% in 1 day (exhausted in 10d) | `1d` | `2h` | Create Jira / Slack alert |
| **Ticket (Low)** | **1×** | 10% in 3 days (exhausted in 30d) | `3d` | `6h` | Weekly reliability review |

---

## 4. Gating Argo Rollouts Canaries with Live SLO Burn Rate

Pair Sloth's generated recording rules with **Argo Rollouts `AnalysisTemplate`** to automatically abort bad releases before 100% of users feel them.

```yaml
apiVersion: argoproj.io/v1alpha1
kind: AnalysisTemplate
metadata:
  name: slo-burn-rate-gate
  namespace: checkout
spec:
  args:
    - name: service-name
  metrics:
    - name: error-budget-fast-burn
      interval: 1m
      count: 5
      failureLimit: 1
      # Fail canary if 5m burn rate > 5x OR if 30-day error budget is already < 10% remaining
      successCondition: result[0] < 5
      provider:
        prometheus:
          address: http://prometheus.monitoring.svc:9090
          query: |
            max(
              slo:sli_error:ratio_rate5m{sloth_service="{{args.service-name}}"}
              / on(sloth_id) group_left()
              (1 - slo:objective:ratio{sloth_service="{{args.service-name}}"})
            )
```

---

## 5. Essential Error-Budget PromQL Queries (Generated by Sloth)

```promql
# 1. Error Budget Remaining % (0.0 to 1.0) over 30-day rolling window
1 - (
  slo:sli_error:ratio_rate30d{sloth_service="checkout-api"}
  / (1 - slo:objective:ratio{sloth_service="checkout-api"})
)

# 2. Current Real-Time Burn Rate Multiplier (1.0 = burning exactly on pace for 30d)
slo:sli_error:ratio_rate5m{sloth_service="checkout-api"}
  / (1 - slo:objective:ratio{sloth_service="checkout-api"})

# 3. Services currently in Error Budget Freeze (< 0% remaining)
(1 - (slo:sli_error:ratio_rate30d / (1 - slo:objective:ratio))) < 0
```

---

## 6. Production Gotchas

1. **Low-Traffic Services Break Naive Burn-Rate Math**: If an internal service only gets 2 requests/hour, 1 failed request causes a 50% error rate and instant false pages. Fix this by adding **synthetic blackbox probes**, extending windows, or requiring `total_requests > N` in the alert condition.
2. **Never alert on both Cause AND Symptom for the same page**: Page on **SLO burn rate** (user symptom); route high CPU/disk/pod-restart metrics to **dashboards & context enrichment** (for HolmesGPT / Keep).
3. **Agree on the Error Budget Policy before deploying**: An SLO with no consequence when budget hits `0%` is just a vanity chart. Write a 1-paragraph policy agreed with Product Engineering (e.g., *"When 30-day budget < 0%, pause non-P0 feature launches and dedicate next sprint to reliability debt"*).
