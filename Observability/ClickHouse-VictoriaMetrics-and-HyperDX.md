# ClickHouse, VictoriaMetrics & HyperDX High-Cardinality Observability Cheatsheet

In 2026–2027, engineering teams facing `$500k–$2M+/year` SaaS observability bills (Datadog / Splunk / New Relic) or JVM heap OOMs in Elasticsearch are migrating en masse to **columnar + single-binary high-cardinality stacks**: **VictoriaMetrics + VictoriaLogs** (ultra-low RAM drop-in for Prometheus & Loki) and **ClickHouse + HyperDX / SigNoz** (unified OTel Wide Events: Logs + Traces + Metrics in one sub-second SQL engine).

---

## 1. Architecture Comparison: Legacy vs. 2026 Columnar Stack

```text
All Telemetry (OTLP: Logs + Traces + Metrics + Wide Events + Session Replays)
      │
      ▼
OpenTelemetry Collector (Batch + Memory Limiter + Cardinality Guard)
      │
      ├──► Option A (Metrics + Logs Lean Stack): VictoriaMetrics Cluster + VictoriaLogs
      │       └─ 5-10x lower RAM than Prometheus/Loki/ELK · PromQL/MetricsQL + LogsQL
      │
      └──► Option B (Unified Wide-Event SQL Stack): ClickHouse (S3 Tiered) + HyperDX / SigNoz
              └─ Sub-second GROUP BY across high-cardinality `user_id`, `tenant_id`, `trace_id`
```

| Dimension | Prometheus + ELK | VictoriaMetrics + VictoriaLogs | ClickHouse + HyperDX / SigNoz |
| --- | --- | --- | --- |
| **RAM Footprint (10M active series / 1TB logs/day)** | Very High (JVM heap tuning pain) | **Lowest** (Go single binaries, ~5–10× less RAM) | Low-Medium (columnar ZSTD compression ~10–15×) |
| **High-Cardinality Queries (`user_id`, `request_id`)** | Breaks Prometheus TSDB & Loki | VictoriaLogs handles arbitrary high cardinality effortlessly | **Best in class** (ClickHouse vectorized scan + Bloom/Inverted indexes) |
| **Query Language** | PromQL + Lucene/KQL | MetricsQL (PromQL superset) + **LogsQL** | SQL + Lucene-style search UI (HyperDX) |
| **Best Fit** | Legacy enterprise setups | Small-to-huge K8s clusters wanting lowest ops overhead | Teams adopting **Observability 2.0 Wide Events** (unified logs/traces/metrics) |

---

## 2. VictoriaMetrics & VictoriaLogs Essential Production Config & Queries

### High-Efficiency `vmagent` Relabeling (Drop Cardinality Bombs Before Storage!)

```yaml
# vmagent scrape/relabel config: strip high-cardinality pod UIDs & unused Go runtime buckets
relabel_configs:
  - action: labeldrop
    regex: "(pod_template_hash|controller_revision_hash|container_id)"
metric_relabel_configs:
  # Drop expensive histogram buckets for non-critical debug endpoints
  - source_labels: [__name__, path]
    regex: "http_request_duration_seconds_bucket;(/healthz|/metrics|/favicon.ico)"
    action: drop
```

### VictoriaLogs `LogsQL` Power Queries (10× Faster & Cleaner Than LogQL)

```text
# 1. Find 5xx errors in payments namespace over last 15m, excluding healthchecks
_time:15m namespace:payments level:error -path:/healthz

# 2. Top 10 failing user_ids or tenant_ids with p99 latency directly from JSON logs!
_time:1h service:checkout status:>=500
  | unpack_json
  | stats by (tenant_id, error_code) count() as errs, quantile(0.99, duration_ms) as p99_ms
  | sort by (errs desc)
  | limit 10

# 3. Correlate all logs across microservices by trace_id in milliseconds
_time:24h trace_id:"4bf92f3577b34da6a3ce929d0e0e4736" | sort by (_time asc)
```

### VictoriaMetrics `MetricsQL` Upgrades Over Standard PromQL

```promql
# 1. Share of errors without writing repeating metric selectors twice (`share_le` / `rollup_rate`)
sum(rate(http_requests_total{status=~"5.."}[5m])) / sum(rate(http_requests_total[5m]))

# 2. Automatically align shifted weekend traffic anomalies (`running_avg` + `lag`)
default_rollup(http_requests_total[5m]) > 2 * default_rollup(http_requests_total[5m] offset 7d)

# 3. Detect cardinality explosions instantly via VictoriaMetrics TSDB status endpoint
# curl -s http://vmselect:8481/select/0/prometheus/api/v1/status/tsdb | jq '.data.seriesCountByMetricName[:10]'
```

---

## 3. ClickHouse OTel Schema & Wide-Event Analytics (HyperDX / SigNoz)

In **Observability 2.0**, instead of emitting 30 fragmented log lines per HTTP request, services emit **1 structured Wide Event** (or canonical span) containing `tenant_id`, `user_tier`, `db_queries`, `cache_hit`, `model_name`, `cost_usd`, and `status_code`.

### Optimal ClickHouse `otel_logs` Table (ZSTD + Bloom Filter + S3 Cold Tier)

```sql
CREATE TABLE otel_logs (
    Timestamp DateTime64(9) CODEC(Delta(8), ZSTD(1)),
    TraceId String CODEC(ZSTD(1)),
    SpanId String CODEC(ZSTD(1)),
    SeverityText LowCardinality(String) CODEC(ZSTD(1)),
    ServiceName LowCardinality(String) CODEC(ZSTD(1)),
    Body String CODEC(ZSTD(1)),
    LogAttributes Map(LowCardinality(String), String) CODEC(ZSTD(1)),
    INDEX idx_trace_id TraceId TYPE bloom_filter(0.001) GRANULARITY 1,
    INDEX idx_body Body TYPE tokenbf_v1(32768, 3, 0) GRANULARITY 1
)
ENGINE = MergeTree()
PARTITION BY toDate(Timestamp)
ORDER BY (ServiceName, SeverityText, toUnixTimestamp(Timestamp), TraceId)
TTL toDateTime(Timestamp) + INTERVAL 7 DAY TO VOLUME 's3_cold',
    toDateTime(Timestamp) + INTERVAL 90 DAY DELETE
SETTINGS storage_policy = 'hot_nvme_to_s3';
```

### Sub-Second Production Incident Forensic SQL Query

```sql
-- Diagnose which exact customer tier, K8s node, and deployment SHA caused a p99 latency spike
SELECT
    ResourceAttributes['k8s.node.name'] AS node,
    ResourceAttributes['service.version'] AS git_sha,
    SpanAttributes['tenant.tier'] AS tier,
    count() AS requests,
    countIf(StatusCode = 'STATUS_CODE_ERROR') AS errors,
    round(quantileExact(0.99)(Duration) / 1e6, 1) AS p99_ms
FROM otel_traces
WHERE Timestamp >= now() - INTERVAL 30 MINUTE
  AND ServiceName = 'checkout-api'
GROUP BY node, git_sha, tier
HAVING requests > 50
ORDER BY p99_ms DESC
LIMIT 15;
```

---

## 4. Production Gotchas

1. **ClickHouse `ORDER BY` key makes or breaks query latency**: Always put low-cardinality filter columns (`ServiceName`, `SeverityText`) **before** `Timestamp` in `ORDER BY`, and use `LowCardinality(String)` for repeated keys to cut storage and RAM by 60%+.
2. **Never send tiny unbatched inserts to ClickHouse**: ClickHouse creates a new disk part per `INSERT` — sending 100 tiny batches/sec triggers `Too many parts` crashes. Always buffer in the OTel Collector (`send_batch_size: 10000`, `timeout: 5s`) or enable `async_insert = 1`.
3. **Always cap VictoriaMetrics churn**: Enable `-search.maxUniqueTimeseries` and alert on `vm_new_timeseries_created_total` spikes so a developer accidentally putting `request_id` in a Prometheus label cannot degrade cluster performance.


## **5. Hidden, Rare & ClickHouse / VictoriaMetrics Commands**

```sql
-- ClickHouse: catch slow queries, merge backlog & oversized tables
SELECT query_duration_ms, read_rows,
       formatReadableSize(memory_usage) AS mem, query
FROM system.query_log WHERE type = 'QueryFinish'
  AND event_time > now() - INTERVAL 15 MINUTE
ORDER BY query_duration_ms DESC LIMIT 10;

SELECT table, count() AS parts, formatReadableSize(sum(bytes_on_disk)) AS size
FROM system.parts WHERE active GROUP BY table ORDER BY parts DESC LIMIT 15;
```

```bash
# VictoriaMetrics: rule unit tests, migration & storage inspection
# test MetricsQL/PromQL alerts offline in CI
vmalert-tool unittest --files='alerts_test.yml'
# bulk-migrate historical Prometheus TSDB snapshots cleanly
vmctl prometheus --prom-snapshot=/path/to/snap --vm-addr=http://vm:8428
```
