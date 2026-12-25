# Telemetry Pipeline Diagnostics — Advanced Cheatsheet

**Troubleshoot OpenTelemetry Collector pipelines, exporters, sampling, and trace context propagation.**

---

## **1. OpenTelemetry Collector**

```bash
otelcol-contrib --version
otelcol-contrib validate --config=collector.yaml
curl -fsS http://127.0.0.1:13133/
curl -fsS http://127.0.0.1:8888/metrics | grep otelcol_
curl -fsS http://127.0.0.1:1777/debug/pprof/heap > heap.pb.gz
```

---

## **2. Trace Context & OTLP Checks**

```bash
# Check service reachability and OTLP ports
nc -vz <collector> 4317
nc -vz <collector> 4318
# Inspect W3C trace context headers in a controlled test
curl -sv -H 'traceparent: 00-<32-hex-trace-id>-<16-hex-span-id>-01' https://<service>/health
```

---

## **3. Jaeger / Tempo / Metrics**

```bash
curl -fsS "$JAEGER_URL/api/services" | jq .
curl -fsS "$TEMPO_URL/ready"
curl -fsS "$PROM_URL/api/v1/targets" | jq '.data.activeTargets[] | {scrapeUrl,health,lastError}'
```

---

## **4. Pipeline Failure Signals**

- Receiver accepted vs refused telemetry; exporter send failures and queue saturation.
- Memory limiter refusals, batch processor latency, retry exhaustion, and dropped spans.
- Sampling configuration mismatch across services; missing parent context at async boundaries.
- Clock skew and inconsistent resource attributes that split one service into many identities.

**Keep collector health endpoints private.** Profiling endpoints may expose process data and should be enabled only for controlled diagnostics.