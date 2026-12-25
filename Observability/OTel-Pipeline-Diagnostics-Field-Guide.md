# OpenTelemetry Pipeline Diagnostics Field Guide

**Troubleshoot collector pipelines, exporters, sampling, and trace context propagation.**

---

## **1. Collector Health & Metrics**

```bash
otelcol-contrib --version
otelcol-contrib validate --config=collector.yaml
curl -fsS http://127.0.0.1:13133/
curl -fsS http://127.0.0.1:8888/metrics | grep otelcol_
curl -fsS http://127.0.0.1:1777/debug/pprof/heap > heap.pb.gz
```

## **2. OTLP Reachability & Trace Context**

```bash
nc -vz <collector> 4317
nc -vz <collector> 4318
curl -sv -H 'traceparent: 00-<32-hex-trace-id>-<16-hex-span-id>-01' https://<service>/health
```

## **3. Backend Checks**

```bash
curl -fsS "$JAEGER_URL/api/services" | jq .
curl -fsS "$TEMPO_URL/ready"
curl -fsS "$PROM_URL/api/v1/targets" | jq '.data.activeTargets[] | {scrapeUrl,health,lastError}'
```

**Failure signals:** exporter send failures, queue saturation, memory limiter refusals, retry exhaustion, dropped spans, sampling mismatch, clock skew, and inconsistent resource attributes. Keep profiling endpoints private.